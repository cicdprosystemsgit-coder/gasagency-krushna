"use client";

import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Suspense, useEffect } from "react";
import {
  ShieldOff,
  Clock,
  ArrowRight,
  Home,
  LogIn,
  Flame,
  CheckCircle2,
} from "lucide-react";
import { CylinderLoader } from "@/components/ui/CylinderLoader";
import { AuthHeroIllustration } from "@/components/auth/AuthHeroIllustration";
import { AuthWebShowcase } from "@/components/auth/AuthWebShowcase";

// ── Timeline step component ───────────────────────────────────────────────────
function TimelineStep({
  icon,
  title,
  description,
  active,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  active?: boolean;
}) {
  return (
    <div
      className={`flex items-start gap-3 p-3.5 rounded-2xl border transition-all ${
        active
          ? "bg-blue-50/90 dark:bg-blue-950/35 border-blue-200 dark:border-blue-800/50"
          : "bg-[#F1F5F9] dark:bg-slate-800/60 border-transparent"
      }`}
    >
      <div
        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
          active
            ? "bg-blue-600 text-white shadow-xs"
            : "bg-white dark:bg-slate-800 text-blue-600 dark:text-blue-400"
        }`}
      >
        {icon}
      </div>
      <div>
        <p
          className={`text-[13px] font-bold leading-snug mb-0.5 ${
            active
              ? "text-slate-900 dark:text-white"
              : "text-slate-700 dark:text-slate-200"
          }`}
        >
          {title}
        </p>
        <p className="text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">
          {description}
        </p>
      </div>
    </div>
  );
}

// ── Inner page content (uses useSearchParams → needs Suspense boundary) ──────
function SessionExpiredContent() {
  const params = useSearchParams();
  const reason = params.get("reason") ?? "inactivity";

  // Ensure stale session cookies & inactivity timestamp are cleared when landing here
  // so clicking "Sign in" always opens the login form cleanly instead of looping back.
  useEffect(() => {
    try {
      localStorage.removeItem("ga_last_activity");
    } catch {
      // ignore storage errors
    }
    fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
  }, []);

  const isInactivity = reason === "inactivity";
  const isManual = reason === "logout";

  const headline = isInactivity
    ? "Your session has expired"
    : isManual
    ? "You have been signed out"
    : "Session ended";

  const subtext = isInactivity
    ? "For your security, sessions are automatically closed after 6 hours of inactivity. Please sign in again to continue."
    : isManual
    ? "You have successfully signed out of the platform. Sign in again whenever you're ready."
    : "Your session is no longer active. Please sign in to continue.";

  return (
    <div
      className="min-h-screen w-full relative overflow-hidden bg-[#F8FAFC] dark:bg-[#070B19] text-slate-900 dark:text-slate-100 flex flex-col justify-between px-4 sm:px-6 transition-colors"
      style={{
        paddingTop: "calc(1rem + var(--safe-area-top, 0px))",
        paddingBottom: "calc(1.25rem + var(--safe-area-bottom, 0px))",
      }}
    >
      {/* Decorative Royal-Blue Circular Backdrop matching Webapp Theme */}
      <div className="pointer-events-none fixed inset-0 flex items-center justify-center overflow-hidden">
        <div className="relative w-[min(92vw,540px)] lg:w-[760px] aspect-square">
          <div className="w-full h-full rounded-full bg-gradient-to-br from-blue-600/75 via-blue-400/45 to-blue-100 dark:from-blue-900/40 dark:via-blue-700/20 dark:to-slate-900/50 opacity-85 shadow-2xl shadow-blue-500/15 dark:shadow-black/40" />
          <div className="absolute -top-3 left-6 sm:left-4 w-10 h-10 rounded-full bg-blue-700 dark:bg-blue-700/60 opacity-90 shadow-md" />
          <div className="absolute bottom-6 -right-1 w-7 h-7 rounded-full bg-blue-300 dark:bg-blue-500/40 opacity-85" />
          <div className="hidden sm:block absolute top-14 -right-6 w-4 h-4 rounded-full bg-blue-200 dark:bg-blue-800/50" />
        </div>
      </div>

      {/* Top Navigation */}
      <header className="relative z-50 w-full max-w-[460px] lg:max-w-5xl mx-auto flex items-center justify-between py-2">
        <Link
          href="/"
          prefetch={false}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/95 dark:bg-slate-900/85 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/60 shadow-xs"
        >
          <span className="w-6 h-6 rounded-lg bg-blue-600 flex items-center justify-center text-white">
            <Flame className="w-3.5 h-3.5 text-white" />
          </span>
          <span className="text-xs font-bold tracking-tight text-slate-900 dark:text-white">
            GasAgency <span className="text-blue-600 dark:text-blue-400">PRO</span>
          </span>
        </Link>

        <a
          href="/login"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white shadow-sm shadow-blue-600/20 transition-all"
        >
          <LogIn className="w-3.5 h-3.5" />
          Sign in
        </a>
      </header>

      {/* Responsive Split Container: Mobile Card (<lg) / Two-Column Laptop Web Layout (lg+) */}
      <main className="relative z-10 w-full max-w-[460px] lg:max-w-5xl mx-auto my-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-10 items-center">
          {/* Laptop / Desktop Left Showcase Panel */}
          <div className="lg:col-span-6">
            <AuthWebShowcase
              variant="2fa"
              badge={isInactivity ? "Auto-Security Lock" : "Session Cleared"}
              headline="Your Agency Workspace Remains Safe."
              description="Automatic inactivity expiry closes idle browser tabs while preserving all cylinder ledgers, daily cash books, and runsheet records."
              roleLabels={["Zero Data Loss", "Encrypted Sessions", "Instant Re-Entry"]}
            />
          </div>

          {/* Mobile & Laptop Session Status Card */}
          <div className="lg:col-span-6 w-full max-w-[460px] mx-auto">
            <div className="bg-white dark:bg-[#0F172A] rounded-[28px] shadow-[0_24px_65px_-16px_rgba(37,99,235,0.16)] dark:shadow-[0_24px_65px_-16px_rgba(0,0,0,0.65)] border border-slate-200/80 dark:border-slate-800 px-6 sm:px-8 pt-6 pb-7 space-y-5">
              {/* Custom Illustration (Mobile/Tablet inline) */}
              <div className="lg:hidden">
                <AuthHeroIllustration variant="2fa" />
              </div>

              {/* Status Pill & Copy */}
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-100 dark:border-blue-900/50">
                  <ShieldOff className="w-3 h-3 text-orange-500" />
                  {isInactivity ? "Security — Auto Logout" : "Signed Out"}
                </div>

                <h1 className="text-[24px] sm:text-[26px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
                  {headline}
                </h1>

                <p className="text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {subtext}
                </p>
              </div>

              {/* What happened timeline — only for inactivity */}
              {isInactivity && (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 pl-1">
                    What happened?
                  </p>
                  <TimelineStep
                    icon={<CheckCircle2 className="w-4 h-4" />}
                    title="You logged in successfully"
                    description="Your 6-hour activity window started when you signed in."
                  />
                  <TimelineStep
                    icon={<Clock className="w-4 h-4" />}
                    title="No activity detected for 6 hours"
                    description="The system did not detect any page visit or interaction within the 6-hour window."
                    active
                  />
                  <TimelineStep
                    icon={<ShieldOff className="w-4 h-4" />}
                    title="Session automatically closed"
                    description="Your session was terminated to protect your account and company data."
                  />
                </div>
              )}

              {/* Action buttons */}
              <div className="space-y-2.5 pt-1">
                <a
                  href="/login"
                  className="w-full flex items-center justify-center gap-2 py-3.5 px-6 rounded-full font-semibold text-[15px] text-white bg-blue-600 hover:bg-blue-700 shadow-lg shadow-blue-600/25 transition-all"
                >
                  <LogIn className="w-4 h-4" />
                  Sign in again
                  <ArrowRight className="w-4 h-4" />
                </a>

                <Link
                  href="/"
                  prefetch={false}
                  className="w-full flex items-center justify-center gap-2 py-3 px-6 rounded-full font-semibold text-[13.5px] bg-[#F1F5F9] hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 transition-all"
                >
                  <Home className="w-4 h-4" />
                  Back to home
                </Link>
              </div>

              {/* Security note */}
              <div className="flex items-start gap-2.5 rounded-2xl px-4 py-3 bg-emerald-50/85 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/40">
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <p className="text-[11.5px] text-emerald-800 dark:text-emerald-200/85 leading-relaxed">
                  <span className="font-bold">Your data is safe.</span> No data was lost — simply
                  sign in to resume your agency work.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer Copyright */}
      <footer className="relative z-10 w-full text-center py-2">
        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Sessions expire after 6 hours of inactivity • © {new Date().getFullYear()} All
          Copyright and Rights Reserved by{" "}
          <a
            href="https://www.cicdtech.in/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-blue-600 dark:text-blue-400 hover:underline"
          >
            CICD Tech
          </a>
        </p>
      </footer>
    </div>
  );
}

// ── Page export (wraps in Suspense for useSearchParams) ──────────────────────
export default function SessionExpiredPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#070B19]">
          <CylinderLoader size="md" message="Verifying session..." />
        </div>
      }
    >
      <SessionExpiredContent />
    </Suspense>
  );
}
