import Link from "next/link";
import type { Metadata } from "next";
import BookDemoForm from "@/app/BookDemoForm";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import {
  Flame,
  ArrowLeft,
  Clock,
  PhoneCall,
  CheckCircle2,
  Shield,
} from "lucide-react";

export const metadata: Metadata = {
  title: "Book Your Agency Demo | GasAgency Pro",
  description:
    "Schedule a guided walkthrough for your LPG distribution agency with our operations specialist.",
};

const DEMO_HIGHLIGHTS = [
  { icon: Clock, title: "Quick 20-minute tailored demonstration" },
  { icon: PhoneCall, title: "Direct call or video screen-share" },
  { icon: CheckCircle2, title: "Complimentary setup & master data import" },
  { icon: Shield, title: "Zero long-term lock-in contract" },
];

export default function SignupPage() {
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
        <div className="relative w-[min(92vw,580px)] lg:w-[780px] aspect-square">
          <div className="w-full h-full rounded-full bg-gradient-to-br from-blue-600/75 via-blue-400/45 to-blue-100 dark:from-blue-900/40 dark:via-blue-700/20 dark:to-slate-900/50 opacity-85 shadow-2xl shadow-blue-500/15 dark:shadow-black/40" />
          <div className="absolute -top-3 left-6 sm:left-4 w-10 h-10 rounded-full bg-blue-700 dark:bg-blue-700/60 opacity-90 shadow-md" />
          <div className="absolute bottom-6 -right-1 w-7 h-7 rounded-full bg-blue-300 dark:bg-blue-500/40 opacity-85" />
          <div className="hidden sm:block absolute top-14 -right-6 w-4 h-4 rounded-full bg-blue-200 dark:bg-blue-800/50" />
        </div>
      </div>

      {/* Top Navigation & Language Bar */}
      <header className="relative z-50 w-full max-w-[520px] lg:max-w-5xl mx-auto flex items-center justify-between py-2">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/95 dark:bg-slate-900/85 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/60 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 shadow-xs transition-all"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Sign In
        </Link>

        <LanguageSwitcher />
      </header>

      {/* Responsive Split Container: Mobile & Laptop Book Demo Walkthrough */}
      <main className="relative z-10 w-full max-w-[520px] lg:max-w-5xl mx-auto my-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-12 items-center">
          {/* Left Guided Walkthrough Information (Desktop showcase) */}
          <div className="lg:col-span-6">
            <div className="rounded-[32px] bg-white/88 dark:bg-[#0F172A]/90 backdrop-blur-xl border border-slate-200/80 dark:border-slate-800/80 shadow-[0_24px_65px_-16px_rgba(37,99,235,0.14)] dark:shadow-[0_24px_65px_-16px_rgba(0,0,0,0.6)] p-6 sm:p-8 xl:p-9 space-y-6">
              <div>
                <span className="font-mono text-[11px] uppercase tracking-wider text-blue-600 dark:text-blue-400 font-bold bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800/60 px-3 py-1 rounded-full">
                  Get Started
                </span>

                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mt-4 mb-3 leading-tight">
                  Schedule a Guided Walkthrough for Your Agency
                </h1>

                <p className="text-[13.5px] sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Our operations specialist will walk you through the entire live system using
                  realistic agency data, demonstrate how the cash counter and godown gate modules
                  operate, and answer your team&apos;s specific questions.
                </p>
              </div>

              <div className="space-y-3.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                {DEMO_HIGHLIGHTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200/60 dark:border-blue-800/60 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="font-medium">{item.title}</span>
                    </div>
                  );
                })}
              </div>

              <div className="p-4 rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50">
                <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                  <strong>Agency Owner Hotline:</strong> Have urgent questions? Call our technical
                  onboarding lead directly at <strong>+91 98765 43210</strong> (Mon-Sat, 9 AM - 7
                  PM).
                </p>
              </div>
            </div>
          </div>

          {/* Right Book Your Agency Demo Card */}
          <div className="lg:col-span-6 w-full max-w-[460px] mx-auto">
            <div className="bg-white dark:bg-[#0F172A] rounded-[28px] shadow-[0_24px_65px_-16px_rgba(37,99,235,0.16)] dark:shadow-[0_24px_65px_-16px_rgba(0,0,0,0.65)] border border-slate-200/80 dark:border-slate-800 px-6 sm:px-8 pt-6 pb-7">
              {/* Compact Brand Lockup */}
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-sm shadow-blue-500/25">
                    <Flame className="w-4 h-4 text-white" />
                  </div>
                  <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                    GasAgency{" "}
                    <span className="text-[10px] font-mono font-semibold uppercase px-1.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/60">
                      PRO
                    </span>
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-100 dark:border-blue-900/60 px-2.5 py-1 rounded-full">
                  Free Live Demo
                </span>
              </div>

              <div className="mb-5">
                <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Book Your Agency Demo
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Enter your agency details to reserve a demo slot.
                </p>
              </div>

              <BookDemoForm />

              <p className="text-center text-xs text-slate-500 dark:text-slate-400 pt-4 mt-4 border-t border-slate-100 dark:border-slate-800">
                Already have an account?{" "}
                <Link
                  href="/login"
                  className="font-bold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Sign In
                </Link>
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Footer Copyright */}
      <footer className="relative z-10 w-full text-center py-2">
        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          © {new Date().getFullYear()} All Copyright and Rights Reserved by{" "}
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
