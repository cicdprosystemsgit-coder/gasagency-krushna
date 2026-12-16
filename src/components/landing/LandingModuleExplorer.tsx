"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  PackageCheck,
  ShieldCheck,
  TrendingUp,
  Truck,
  Wallet,
} from "lucide-react";

const PLATFORM_DOMAINS = [
  {
    id: "godown",
    tab: "Godown & Stock",
    title: "Real-Time Cylinder & Regulator Register",
    summary:
      "Monitor opening balances, plant truck inward receipts, consumer New Connection / TV moves, empty returns, and physical yard audits across every cylinder capacity.",
    image: "/images/auth/lpg-godown-hub.jpg",
    icon: PackageCheck,
    metrics: [
      { label: "Capacities", value: "5kg, 14.2kg, 19kg, 47kg + Regulators" },
      { label: "Variance Audit", value: "Physical vs Computer Stock" },
    ],
    capabilities: [
      "Plant truck inward & empty return gate passes",
      "NC / TV transfers & regulator serial replacements",
      "Min/max reorder limits & damaged valve quarantine",
      "Shared live sync across Godown Keeper and Admin",
    ],
  },
  {
    id: "delivery",
    tab: "Fleet & Field App",
    title: "Vehicle Dispatch, Delivery Plans & GPS",
    summary:
      "Allocate loads to agency vehicles, accept delivery boy cylinder requests, capture doorstep cash or UPI payments, and inspect routes on live GPS maps.",
    image: "/images/auth/delivery-fleet-mobile.jpg",
    icon: Truck,
    metrics: [
      { label: "Field UX", value: "Touch-first Mobile & Bottom Nav" },
      { label: "Tracking", value: "GPS Map + Trip Load Ledger" },
    ],
    capabilities: [
      "Vehicle loading & trip sheet quantity reconciliation",
      "Delivery boy request approval queue from godown",
      "Pending customer empty cylinder collection tracking",
      "Multilingual interface for regional delivery teams",
    ],
  },
  {
    id: "cash",
    tab: "Cash & Closing",
    title: "Daily Sheet Calculator & Cash Denomination",
    summary:
      "Reconcile every cylinder dispatched against deliveries, returned empties, unsold full cylinders, and exact physical currency notes at shift end.",
    image: "/images/auth/cash-reconciliation.jpg",
    icon: Wallet,
    metrics: [
      { label: "Cash Control", value: "Physical Currency Note Counter" },
      { label: "Pipeline", value: "4-Stage Approval Lock" },
    ],
    capabilities: [
      "Live formula validation: Allocated = Delivered + Empty + Full",
      "Separate UPI, QR & cash breakdown per delivery staff",
      "Cashier counter verification & shortage flagging",
      "Day-end audit lock preventing unapproved back-edits",
    ],
  },
  {
    id: "commercial",
    tab: "B2B & GST",
    title: "Commercial Sales, Credit Ledger & Banking",
    summary:
      "Run dedicated B2B accounts for hotels, caterers, and industrial buyers with automated udhari aging, GST invoices, payment receipts, and synced bank transfers.",
    image: "/images/auth/commercial-billing-gst.jpg",
    icon: Building2,
    metrics: [
      { label: "Compliance", value: "HSN Tax Rate & GST Ledgers" },
      { label: "Banking", value: "Agency & Personal Account Statements" },
    ],
    capabilities: [
      "Commercial refill billing with instant udhari booking",
      "Customer credit ledger & payment receipt reconciliation",
      "GST tax invoice generation with HSN summaries",
      "Oil company payments & bank-to-bank fund transfers",
    ],
  },
  {
    id: "fleet",
    tab: "Fleet & Assets",
    title: "Vehicle Maintenance, Fuel & Assets",
    summary:
      "Control operating overheads by recording per-vehicle diesel/fuel entries, servicing intervals, cylinder equipment assets, and categorized office expenses.",
    image: "/images/auth/vehicle-fleet-maintenance.jpg",
    icon: ShieldCheck,
    metrics: [
      { label: "Overheads", value: "Diesel Logs & Category Budgets" },
      { label: "Receipts", value: "PDF & Photo Backup in Cloud" },
    ],
    capabilities: [
      "Vehicle fleet registry, route expenses & fuel logs",
      "PDF expense receipts archived securely to Google Drive",
      "Agency physical asset valuation & equipment ledger",
      "Employee expense claim submission & review flow",
    ],
  },
  {
    id: "analytics",
    tab: "P&L, ITR & HR",
    title: "Monthly Master Records, Tax & Team Payroll",
    summary:
      "Close every month cleanly with a consolidated cash-flow P&L statement, daily margin table, Tax & ITR audit export, GPS geofenced attendance, and payroll.",
    image: "/images/auth/monthly-analytics-master.jpg",
    icon: TrendingUp,
    metrics: [
      { label: "Exports", value: "Instant PDF & Excel Statements" },
      { label: "Workforce", value: "Geofenced Attendance, Leave & Payroll" },
    ],
    capabilities: [
      "Consolidated monthly P&L & product-wise profit breakdown",
      "Tax & ITR summary with Assessment Year filtering",
      "GPS attendance heatmap, streaks & leave approvals",
      "Staff salary payouts, advances & recovery ledger",
    ],
  },
];

const MARQUEE_DOMAINS = [...PLATFORM_DOMAINS, ...PLATFORM_DOMAINS];

export function LandingModuleExplorer() {
  const [activeIdx, setActiveIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const total = PLATFORM_DOMAINS.length;
  const current = PLATFORM_DOMAINS[activeIdx] ?? PLATFORM_DOMAINS[0];
  const Icon = current.icon;

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % total);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [isPaused, total]);

  const handlePrev = () => setActiveIdx((prev) => (prev - 1 + total) % total);
  const handleNext = () => setActiveIdx((prev) => (prev + 1) % total);

  return (
    <div
      className="space-y-6"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={() => setIsPaused(false)}
    >
      {/* Touch-Friendly Domain Selector Strip */}
      <div
        role="tablist"
        aria-label="GasAgency Pro modules"
        className="flex items-center gap-2 overflow-x-auto pb-1.5 scrollbar-none"
      >
        {PLATFORM_DOMAINS.map((domain, idx) => {
          const TabIcon = domain.icon;
          const active = idx === activeIdx;
          return (
            <button
              key={domain.id}
              type="button"
              suppressHydrationWarning
              role="tab"
              aria-selected={active}
              onClick={() => setActiveIdx(idx)}
              className={`relative inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-[13px] font-semibold whitespace-nowrap transition cursor-pointer shrink-0 border ${
                active
                  ? "text-white border-transparent shadow-sm"
                  : "bg-white dark:bg-[#0D1526] text-slate-600 dark:text-slate-300 border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="explorer-active-tab"
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-slate-900 dark:bg-blue-600"
                />
              )}
              <TabIcon className="relative z-10 w-4 h-4 shrink-0" />
              <span className="relative z-10">{domain.tab}</span>
            </button>
          );
        })}
      </div>

      {/* Asymmetric Split Studio Card: Smooth Sliding Photo Track Left + Capabilities Spec Right */}
      <div className="rounded-3xl overflow-hidden border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0D1526] shadow-[0_24px_60px_-24px_rgba(15,23,42,0.12)] grid grid-cols-1 lg:grid-cols-12">
        {/* Smooth Photo Scrolling Viewport */}
        <div className="lg:col-span-7 bg-[#EFF5FF] dark:bg-[#0B1222] border-b lg:border-b-0 lg:border-r border-slate-200/80 dark:border-slate-800 p-4 sm:p-6 flex flex-col justify-center gap-3">
          <div className="w-full rounded-2xl overflow-hidden border border-slate-200/90 dark:border-slate-700/80 bg-[#F8FAFC] shadow-md">
            <div className="aspect-[16/9] w-full overflow-hidden bg-[#F8FAFC]">
              <div
                className="flex w-full h-full transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
                style={{ transform: `translate3d(-${activeIdx * 100}%, 0, 0)` }}
              >
                {PLATFORM_DOMAINS.map((domain) => (
                  <div key={domain.id} className="w-full h-full shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={domain.image}
                      alt={domain.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Slide Navigation Controls */}
          <div className="flex items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-1.5">
              {PLATFORM_DOMAINS.map((domain, idx) => (
                <button
                  key={domain.id}
                  type="button"
                  suppressHydrationWarning
                  aria-label={`View ${domain.tab}`}
                  onClick={() => setActiveIdx(idx)}
                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${idx === activeIdx
                      ? "w-6 bg-blue-600 dark:bg-blue-500"
                      : "w-1.5 bg-slate-300 dark:bg-slate-700 hover:bg-slate-400"
                    }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums mr-1">
                {activeIdx + 1} / {total}
              </span>
              <button
                type="button"
                suppressHydrationWarning
                onClick={handlePrev}
                aria-label="Previous workflow photo"
                className="w-7 h-7 rounded-full bg-white dark:bg-[#0D1526] text-slate-700 dark:text-slate-200 border border-slate-200/90 dark:border-slate-700 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer shadow-2xs"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                suppressHydrationWarning
                onClick={handleNext}
                aria-label="Next workflow photo"
                className="w-7 h-7 rounded-full bg-white dark:bg-[#0D1526] text-slate-700 dark:text-slate-200 border border-slate-200/90 dark:border-slate-700 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer shadow-2xs"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Spec & Feature Details */}
        <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/70 border border-blue-200/70 dark:border-blue-800/60 flex items-center justify-center">
                <Icon className="w-4 h-4" />
              </div>
              <span>{current.tab}</span>
            </div>

            <div>
              <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white leading-snug">
                {current.title}
              </h3>
              <p className="text-xs sm:text-[13.5px] text-slate-600 dark:text-slate-400 leading-relaxed mt-2">
                {current.summary}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {current.metrics.map((m) => (
                <div
                  key={m.label}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200/80 dark:border-slate-800"
                >
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {m.label}
                  </p>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">
                    {m.value}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <ul className="space-y-2.5 pt-4 border-t border-slate-200/80 dark:border-slate-800">
            {current.capabilities.map((cap) => (
              <li
                key={cap}
                className="flex items-start gap-2.5 text-xs sm:text-[13px] text-slate-700 dark:text-slate-300"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Continuous Infinite Photo-Scrolling Reel Across All 6 App Screens */}
      <div className="space-y-2 pt-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Continuous workflow gallery — hover to pause, click any photo to inspect
          </span>
        </div>

        <div
          role="region"
          aria-label="Continuous workflow photo stream"
          className="circular-marquee-viewport overflow-hidden motion-reduce:overflow-x-auto py-1 [mask-image:linear-gradient(to_right,transparent,black_4%,black_96%,transparent)]"
        >
          <div className="circular-marquee-track gap-3.5">
            {MARQUEE_DOMAINS.map((domain, copyIdx) => {
              const idx = copyIdx % total;
              const isSelected = idx === activeIdx;
              const isDuplicate = copyIdx >= total;
              return (
                <button
                  key={`${domain.id}-${copyIdx}`}
                  type="button"
                  suppressHydrationWarning
                  aria-hidden={isDuplicate}
                  tabIndex={isDuplicate ? -1 : 0}
                  onClick={() => setActiveIdx(idx)}
                  className={`group shrink-0 w-[210px] sm:w-[248px] rounded-2xl overflow-hidden border text-left transition-all cursor-pointer ${isSelected
                      ? "bg-white dark:bg-[#0D1526] border-blue-600 ring-2 ring-blue-600/20 shadow-sm"
                      : "bg-white/90 dark:bg-[#0D1526]/80 border-slate-200/85 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                    }`}
                >
                  <div className="aspect-[16/9] w-full overflow-hidden bg-[#F8FAFC]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={domain.image}
                      alt={isDuplicate ? "" : domain.tab}
                      className={`w-full h-full object-cover transition-transform duration-300 ${isSelected ? "scale-[1.03]" : "opacity-90 group-hover:opacity-100 group-hover:scale-[1.02]"
                        }`}
                    />
                  </div>
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-semibold truncate ${isSelected
                            ? "text-blue-700 dark:text-blue-300"
                            : "text-slate-900 dark:text-white"
                          }`}
                      >
                        {domain.tab}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {domain.metrics[0]?.value}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
