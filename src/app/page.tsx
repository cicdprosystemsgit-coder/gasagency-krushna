import Link from "next/link";
import {
  Clock,
  Flame,
  PhoneCall,
  Shield,
  Smartphone,
} from "lucide-react";
import BookDemoForm from "./BookDemoForm";
import InteractiveLandingCockpit from "./InteractiveLandingCockpit";
import {
  ComparisonShowcase,
  FaqAccordionList,
  SecurityGatePipeline,
  SpatialRolePortals,
} from "@/components/landing/LandingEnterpriseSections";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingHero3DStage } from "@/components/landing/LandingHero3DStage";
import { LandingModuleExplorer } from "@/components/landing/LandingModuleExplorer";
import { LandingScrollStory3D } from "@/components/landing/LandingScrollStory3D";

export default function LandingPage() {
  return (
    <div
      className="min-h-screen bg-[#F8FAFC] dark:bg-[#060B16] text-slate-900 dark:text-slate-100 antialiased selection:bg-blue-600 selection:text-white"
      style={{ paddingBottom: "var(--safe-area-bottom, 0px)" }}
    >
      {/* ── Sticky Navigation with Mobile Drawer ── */}
      <LandingHeader />

      {/* ── 1. Asymmetric 12-Col Hero with 3D Interactive Stage ── */}
      <section className="relative overflow-hidden border-b border-slate-200/80 dark:border-slate-800/80 bg-gradient-to-b from-[#EFF5FF]/80 via-[#F8FAFC] to-white dark:from-[#0B1222] dark:via-[#060B16] dark:to-[#060B16]">
        {/* Architectural Backdrop Accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div className="absolute -top-36 left-1/4 w-[640px] h-[480px] rounded-full bg-blue-500/8 dark:bg-blue-600/12 blur-3xl" />
          <div
            className="absolute inset-0 opacity-[0.45] dark:opacity-[0.14]"
            style={{
              backgroundImage:
                "radial-gradient(circle at 1px 1px, rgba(148,163,184,0.38) 1px, transparent 0)",
              backgroundSize: "26px 26px",
            }}
          />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-12 lg:pt-14 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-8 xl:gap-10 items-center">
            {/* Left Copy & Primary Actions */}
            <div className="lg:col-span-5 space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/90 dark:bg-[#0D1526]/90 border border-slate-200/90 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 shadow-2xs">
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <span>Built for Indane, Bharatgas &amp; HP Gas Distributors</span>
              </div>

              <h1 className="text-[32px] sm:text-[44px] xl:text-[50px] font-bold tracking-[-0.035em] text-slate-950 dark:text-white leading-[1.07]">
                Control every cylinder, dispatch, and daily rupee from one system.
              </h1>

              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-[54ch]">
                Run internal godown stock, vehicle loading, delivery runsheets, commercial credit (udhari), physical cash denomination closing, GST invoicing, and monthly P&amp;L—all synced in real time across your agency team.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                <a
                  href="#demo"
                  className="inline-flex items-center justify-center px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-md shadow-blue-600/20 transition"
                >
                  Book a guided walkthrough
                </a>
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center px-6 py-3 rounded-xl bg-white dark:bg-[#0D1526] text-slate-800 dark:text-slate-100 text-sm font-semibold border border-slate-300/85 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition"
                >
                  Sign in to portal
                </Link>
              </div>

              {/* Compact Grounded System Highlights */}
              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800/80 grid grid-cols-3 gap-3 sm:gap-5 max-w-lg">
                <div>
                  <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    6 Role Portals
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Owner to Delivery Boy
                  </p>
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    PDF &amp; Excel Ready
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Daily, Stock &amp; ITR exports
                  </p>
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    Mobile Web &amp; PWA
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Field &amp; Godown optimized
                  </p>
                </div>
              </div>
            </div>

            {/* Right Interactive Real-Time 3D Delivery Game World */}
            <div className="lg:col-span-7">
              <LandingHero3DStage />
            </div>
          </div>
        </div>
      </section>

      {/* ── 2. Role-by-Role Operational Flows (Scroll-Pinned 3D Stepper) ── */}
      <section
        id="story"
        className="pt-14 pb-10 sm:pt-18 sm:pb-12 px-4 sm:px-6 bg-[#F8FAFC] dark:bg-[#0B1222]/65 border-b border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="max-w-3xl space-y-3">
            <span className="inline-block text-xs font-semibold text-blue-600 dark:text-blue-400">
              Real-Time Indian Agency Stories
            </span>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.03em] text-slate-950 dark:text-white leading-tight">
              Follow how every team member works through a live agency day.
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Choose a role below—Delivery Boy, Godown Keeper, Office Staff, Counter Cashier, Operations Manager, or Agency Owner—to inspect how each person handles real customer handoffs, stock tallies, and evening cash lock.
            </p>
          </div>

          <LandingScrollStory3D />
        </div>
      </section>

      {/* ── 3. Complete Platform Tour with 6 Custom Workflow Illustrations ── */}
      <section
        id="platform"
        className="py-16 sm:py-22 px-4 sm:px-6 bg-white dark:bg-[#060B16] border-b border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="max-w-7xl mx-auto space-y-10">
          <div className="max-w-2xl space-y-3">
            <span className="inline-block text-xs font-semibold text-blue-600 dark:text-blue-400">
              Platform Architecture
            </span>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.03em] text-slate-950 dark:text-white leading-tight">
              Six connected workflows covering the complete agency day.
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Every cylinder movement, customer balance, fuel expense, and salary payout shares one source of truth instead of isolated registers.
            </p>
          </div>

          <LandingModuleExplorer />
        </div>
      </section>

      {/* ── 3. Interactive Live Operations Preview ── */}
      <section
        id="cockpit"
        className="py-16 sm:py-22 px-4 sm:px-6 bg-[#F8FAFC] dark:bg-[#0B1222]/70 border-b border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2.5">
              <span className="inline-block text-xs font-semibold text-blue-600 dark:text-blue-400">
                Interactive Product Preview
              </span>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.03em] text-slate-950 dark:text-white leading-tight">
                Inspect how daily data flows across modules.
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-sm">
              Switch between Godown Stock, Delivery Runsheets, Commercial Credit, and Closing Gates using sample operational records.
            </p>
          </div>

          <InteractiveLandingCockpit />
        </div>
      </section>

      {/* ── 4. Architectural Comparison Table (Manual Registers vs GasAgency Pro) ── */}
      <section
        id="comparison"
        className="py-16 sm:py-22 px-4 sm:px-6 bg-white dark:bg-[#060B16] border-b border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="max-w-6xl mx-auto space-y-10">
          <div className="max-w-2xl space-y-3">
            <span className="inline-block text-xs font-semibold text-blue-600 dark:text-blue-400">
              Operational Shift
            </span>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.03em] text-slate-950 dark:text-white leading-tight">
              Built to replace rough paper slips and fragile Excel sheets.
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Eliminate guesswork at day end by enforcing cylinder conservation math and currency-level cash verification.
            </p>
          </div>

          <ComparisonShowcase />
        </div>
      </section>

      {/* ── 5. Six Role-Tailored Workspaces ── */}
      <section
        id="roles"
        className="py-16 sm:py-22 px-4 sm:px-6 bg-[#F8FAFC] dark:bg-[#0B1222]/70 border-b border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="max-w-7xl mx-auto space-y-10">
          <div className="max-w-2xl space-y-3">
            <span className="inline-block text-xs font-semibold text-blue-600 dark:text-blue-400">
              Dedicated Staff Portals
            </span>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.03em] text-slate-950 dark:text-white leading-tight">
              Every team member sees only what their role needs.
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Delivery personnel get focused mobile forms, cashiers verify denominations, and owners see consolidated agency financials.
            </p>
          </div>

          <SpatialRolePortals />
        </div>
      </section>

      {/* ── 6. High-Contrast Sapphire Band: Sequential Accountability & Enterprise Security ── */}
      <section
        id="security"
        className="relative overflow-hidden py-16 sm:py-24 px-4 sm:px-6 bg-[#090F1E] text-white border-b border-slate-800"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 right-1/4 w-[520px] h-[360px] rounded-full bg-blue-600/12 blur-3xl"
        />
        <div className="relative z-10 max-w-7xl mx-auto space-y-12">
          <div className="max-w-2xl space-y-3">
            <span className="inline-block text-xs font-semibold text-blue-400">
              Governance &amp; Security Architecture
            </span>
            <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.03em] text-white leading-tight">
              Four sequential approval gates and hardened data protection.
            </h2>
            <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
              Records flow sequentially from field close to owner sign-off, backed by encrypted PII storage, 2FA, and strict tenant isolation.
            </p>
          </div>

          <SecurityGatePipeline />
        </div>
      </section>

      {/* ── 7. Frequently Asked Questions ── */}
      <section
        id="faq"
        className="py-16 sm:py-22 px-4 sm:px-6 bg-white dark:bg-[#060B16] border-b border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="max-w-4xl mx-auto space-y-8">
          <div className="space-y-2">
            <span className="inline-block text-xs font-semibold text-blue-600 dark:text-blue-400">
              Common Questions
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-[-0.03em] text-slate-950 dark:text-white">
              Practical answers for gas agency distributors
            </h2>
          </div>

          <FaqAccordionList />
        </div>
      </section>

      {/* ── 8. Guided Walkthrough Booking Form ── */}
      <section
        id="demo"
        className="relative overflow-hidden py-16 sm:py-22 px-4 sm:px-6 bg-gradient-to-b from-[#F8FAFC] to-white dark:from-[#0B1222]/80 dark:to-[#060B16] border-b border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="max-w-6xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            <div className="lg:col-span-6 space-y-6">
              <div className="space-y-3">
                <span className="inline-block text-xs font-semibold text-blue-600 dark:text-blue-400">
                  Onboarding &amp; Walkthrough
                </span>
                <h2 className="text-2xl sm:text-4xl font-bold tracking-[-0.03em] text-slate-950 dark:text-white leading-tight">
                  Schedule a guided walkthrough for your agency.
                </h2>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                  See the live godown register, delivery trip sheets, currency note counter, and monthly GST/P&amp;L reports configured around your cylinder types and branch team.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs sm:text-[13px] text-slate-700 dark:text-slate-300">
                {[
                  { icon: Clock, text: "20-minute live system walkthrough" },
                  { icon: PhoneCall, text: "Direct onboarding call or screen-share" },
                  { icon: Smartphone, text: "Mobile PWA setup for delivery staff" },
                  { icon: Shield, text: "Initial cylinder & customer master setup" },
                ].map((row) => {
                  const RowIcon = row.icon;
                  return (
                    <div
                      key={row.text}
                      className="flex items-center gap-3 p-4 rounded-2xl bg-white dark:bg-[#0D1526] border border-slate-200/90 dark:border-slate-800 shadow-2xs hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
                    >
                      <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/70 border border-blue-200/70 dark:border-blue-800/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                        <RowIcon className="w-4 h-4" />
                      </div>
                      <span className="font-medium">{row.text}</span>
                    </div>
                  );
                })}
              </div>

              <div className="p-4 rounded-2xl bg-[#0F172A] dark:bg-[#111C33] border border-slate-800 text-xs text-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-sm">
                <div>
                  <span className="text-blue-400 font-semibold block">Direct Onboarding Desk</span>
                  <span className="text-slate-300">Monday to Saturday, 9:00 AM – 7:00 PM IST</span>
                </div>
                <strong className="text-sm font-bold text-white tabular-nums">+91 98765 43210</strong>
              </div>
            </div>

            <div className="lg:col-span-6 p-6 sm:p-8 rounded-3xl border border-slate-200/95 dark:border-slate-700/80 bg-white dark:bg-[#0D1526] shadow-[0_28px_68px_-20px_rgba(37,99,235,0.16)] dark:shadow-[0_28px_68px_-20px_rgba(0,0,0,0.75)]">
              <div className="mb-5">
                <h3 className="text-lg font-bold text-slate-950 dark:text-white">
                  Book your agency demo
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Share your agency contact details to schedule a personalized session.
                </p>
              </div>
              <BookDemoForm />
            </div>
          </div>
        </div>
      </section>

      {/* ── 9. Enterprise Footer ── */}
      <footer className="bg-[#090F1E] text-slate-400 py-12 px-4 sm:px-6 border-t border-slate-800 text-xs">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 mb-10">
            <div className="col-span-2 md:col-span-1 space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white">
                  <Flame className="w-4 h-4 text-orange-300" />
                </div>
                <span className="font-bold text-sm text-white">GasAgency Pro</span>
              </div>
              <p className="text-slate-400 leading-relaxed text-xs">
                Internal operations, cylinder inventory, B2B credit, and daily cash accounting built for LPG distribution agencies.
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold text-white mb-3">Platform</p>
              <ul className="space-y-2">
                <li><a href="#platform" className="hover:text-white transition-colors">Godown &amp; Stock Register</a></li>
                <li><a href="#platform" className="hover:text-white transition-colors">Fleet &amp; Delivery Trips</a></li>
                <li><a href="#platform" className="hover:text-white transition-colors">Commercial GST &amp; Udhari</a></li>
                <li><a href="#platform" className="hover:text-white transition-colors">Monthly P&amp;L &amp; ITR</a></li>
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold text-white mb-3">Portals</p>
              <ul className="space-y-2">
                <li><Link href="/login" className="hover:text-white transition-colors">Owner &amp; Manager Portal</Link></li>
                <li><Link href="/login" className="hover:text-white transition-colors">Godown Keeper Yard</Link></li>
                <li><Link href="/login" className="hover:text-white transition-colors">Cashier &amp; Counter Staff</Link></li>
                <li><Link href="/login" className="hover:text-white transition-colors">Delivery Mobile App</Link></li>
              </ul>
            </div>

            <div>
              <p className="text-xs font-semibold text-white mb-3">Onboarding</p>
              <ul className="space-y-2">
                <li><a href="#demo" className="hover:text-white transition-colors">Request Walkthrough</a></li>
                <li><Link href="/signup" className="hover:text-white transition-colors">Demo Registration</Link></li>
                <li><a href="mailto:support@gasagency.app" className="hover:text-white transition-colors">support@gasagency.app</a></li>
                <li><Link href="/login" className="hover:text-white transition-colors">Staff Sign In</Link></li>
              </ul>
            </div>
          </div>

          <div className="pt-6 border-t border-slate-800/90 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <p>
              © {new Date().getFullYear()} All Copyright and Rights Reserved by{" "}
              <a
                href="https://www.cicdtech.in/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-blue-400 hover:text-blue-300 underline underline-offset-2"
              >
                CICD Tech
              </a>
            </p>
            <div className="flex items-center gap-4 text-slate-400">
              <span>Role-Based Access Control</span>
              <span>IST Agency Support</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
