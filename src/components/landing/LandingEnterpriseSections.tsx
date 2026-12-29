"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  FileSpreadsheet,
  KeyRound,
  Lock,
  MapPin,
  PackageCheck,
  Plus,
  ShieldCheck,
  Truck,
  UserCheck,
  Wallet,
} from "lucide-react";

const COMPARISON_ROWS = [
  {
    area: "Evening Cash Tally",
    metric: "~3 min close",
    legacy: "Mixed cash & handwritten slips take 2+ hours to reconcile every night.",
    modern: "Denomination counter balances ₹500–₹1 notes against UPI & runsheets in minutes.",
  },
  {
    area: "Plant & Yard Variance",
    metric: "0 shortage",
    legacy: "450-cylinder truck receipts signed manually with delayed empty-return tracking.",
    modern: "Opening + Inward − Dispatched − Returns verified continuously to zero shortage.",
  },
  {
    area: "Commercial Credit (Udhari)",
    metric: "Auto aging",
    legacy: "Hotel & restaurant credit noted in pocket diaries and overlooked.",
    modern: "Structured customer credit ledger, payment receipts, and overdue balance tracking.",
  },
  {
    area: "Field Delivery Oversight",
    metric: "Live GPS sync",
    legacy: "Phone calls to drivers with no visibility into unsold full or customer empties.",
    modern: "Loaded trip allocation, pending empty alerts, and doorstep mode-wise collection.",
  },
  {
    area: "Monthly P&L & GST Audit",
    metric: "1-click PDF/Excel",
    legacy: "Fragmented Excel files and lost paper expense bills before tax filing.",
    modern: "Master Monthly P&L, Tax & ITR summaries, cloud PDF receipts, and Excel/PDF exports.",
  },
];

const WORKSPACE_ROLES = [
  {
    role: "Agency Owner / Admin",
    scope: "Governance, Finance & Multi-Branch",
    accent: "from-blue-600 to-indigo-600",
    icon: Building2,
    points: [
      "Master Monthly P&L, cash flow & bank statements",
      "Final month lock & 4-stage approval authority",
      "Tax/ITR summary, staff payroll & RBAC overrides",
      "Multi-branch management & audit logs",
    ],
  },
  {
    role: "Operations Manager",
    scope: "Daily Oversight & Reconciliation",
    accent: "from-sky-500 to-blue-600",
    icon: UserCheck,
    points: [
      "Daily Sheet, cylinder closing & stock review",
      "Delivery plan scheduling & vehicle assignments",
      "Commercial billing & credit ledger monitoring",
      "Employee leave, attendance & expense approval",
    ],
  },
  {
    role: "Godown Keeper",
    scope: "Yard Inventory & Gate Dispatch",
    accent: "from-indigo-500 to-blue-600",
    icon: PackageCheck,
    points: [
      "Plant truck inward & empty return entries",
      "Delivery boy trip loading & count request queue",
      "Physical vs computer stock closing count",
      "Day-end godown handover verification",
    ],
  },
  {
    role: "Counter Cashier",
    scope: "Drawer Closing & Collections",
    accent: "from-emerald-500 to-teal-600",
    icon: Wallet,
    points: [
      "Note-by-note physical currency counting",
      "Cashier verification for driver submissions",
      "Customer credit payments & receipt matching",
      "End-of-day variance & short-cash flagging",
    ],
  },
  {
    role: "Office Billing Staff",
    scope: "Walk-In Counter & Tax Invoices",
    accent: "from-cyan-500 to-blue-600",
    icon: FileSpreadsheet,
    points: [
      "Office sales, new connections & regulator logs",
      "B2B commercial sales & HSN-ready GST bills",
      "Customer directory & bulk customer imports",
      "Document repository & daily expense entry",
    ],
  },
  {
    role: "Delivery Personnel",
    scope: "Mobile-First Trip Workflow",
    accent: "from-amber-500 to-orange-600",
    icon: Truck,
    points: [
      "Clear touch-first bottom nav for Android & PWA",
      "Submit daily cylinder requests before pickup",
      "Record cash, UPI & pending empty cylinders",
      "Geofenced attendance punch & personal salary view",
    ],
  },
];

const APPROVAL_STAGES = [
  {
    step: "01",
    actor: "Delivery Boy & Godown",
    action: "Trip & Gate Logging",
    verification: "Gate pass + GPS punch verified",
    detail:
      "Drivers log deliveries and payment splits; the godown keeper verifies full and empty returns against truck loads.",
  },
  {
    step: "02",
    actor: "Counter Cashier",
    action: "Denomination Count",
    verification: "₹500–₹1 bundles matched to UPI",
    detail:
      "Physical currency notes and digital UPI receipts are verified against expected collection totals before shift close.",
  },
  {
    step: "03",
    actor: "Operations Manager",
    action: "Ledger & Variance Audit",
    verification: "0 cylinder or rupee variance",
    detail:
      "Daily sheet formulas, commercial udhari bookings, and vehicle balances are audited for any unclosed discrepancies.",
  },
  {
    step: "04",
    actor: "Agency Owner",
    action: "Permanent Ledger Lock",
    verification: "Immutable audit hash sealed",
    detail:
      "Approved daily and monthly books lock cleanly so historical financial records and tax reports cannot be altered silently.",
  },
];

const SECURITY_CONTROLS = [
  {
    icon: ShieldCheck,
    title: "RBAC + User Overrides",
    desc: "Every server action checks agency isolation, base role, custom role, and individual permission rules.",
  },
  {
    icon: KeyRound,
    title: "Fast PIN & TOTP 2FA",
    desc: "Staff sign in with 4–6 digit PINs while owners protect stock adjustments and locks with authenticator 2FA.",
  },
  {
    icon: Lock,
    title: "Encrypted Bank & PII",
    desc: "Sensitive account numbers and credentials are encrypted at rest with automatic inactivity session guards.",
  },
  {
    icon: MapPin,
    title: "GPS Maps & Drive Backup",
    desc: "Live attendance/delivery geofencing plus isolated Google Drive storage for PDF expense receipts.",
  },
];

const FAQS = [
  {
    q: "Does GasAgency Pro replace official oil company portals like SDMS, e-Bharatgas, or HP Gas?",
    a: "No. Your official oil company portal handles statutory allotments and consumer subsidies. GasAgency Pro operates alongside it as your internal command system—reconciling physical cylinder counts, vehicle loading, commercial udhari, daily cash denominations, staff payroll, GST invoices, and monthly profitability.",
  },
  {
    q: "How well does it work for delivery staff on budget Android phones?",
    a: "Mobile views adapt automatically with a thumb-friendly bottom navigation bar, clean tabular forms, GPS punch-in, and regional language support so drivers and godown helpers can submit cylinder requests and collections cleanly without desktop clutter.",
  },
  {
    q: "How are expense receipts, PDFs, and financial reports stored and exported?",
    a: "Expense vouchers and PDF bills are backed up directly into isolated Google Drive storage with strict role-based viewing permissions. Daily Sheets, Stock Registers, Account Statements, Monthly Master Records, and Tax/ITR Summaries export to clean PDF and Excel files.",
  },
  {
    q: "Can we control what managers, cashiers, or office staff can view or edit?",
    a: "Yes. GasAgency Pro enforces role-based access control across every route and server action, with per-user permission overrides, fast 4–6 digit PIN sign-in, optional TOTP two-factor authentication, and automatic inactivity session locks.",
  },
];

export function ComparisonShowcase() {
  const [viewMode, setViewMode] = useState<"compare" | "modern" | "legacy">("compare");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80">
          {[
            { id: "compare" as const, label: "Side-by-Side" },
            { id: "modern" as const, label: "GasAgency Pro" },
            { id: "legacy" as const, label: "Paper & Excel" },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              suppressHydrationWarning
              onClick={() => setViewMode(m.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                viewMode === m.id
                  ? "bg-white dark:bg-[#0D1526] text-slate-950 dark:text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4" />
          Replaces 5 disconnected manual registers
        </span>
      </div>

      <div className="rounded-3xl border border-slate-200/90 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#0D1526] shadow-[0_20px_50px_-24px_rgba(15,23,42,0.12)]">
        <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
          {COMPARISON_ROWS.map((row, idx) => (
            <motion.div
              key={row.area}
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.3, delay: idx * 0.04 }}
              className="grid grid-cols-1 md:grid-cols-12 gap-3.5 md:gap-6 px-5 sm:px-6 py-4 sm:py-5 hover:bg-slate-50/75 dark:hover:bg-slate-900/40 transition-colors items-center"
            >
              <div className="md:col-span-3 flex items-center justify-between md:block gap-2">
                <p className="font-semibold text-sm text-slate-950 dark:text-white">
                  {row.area}
                </p>
                <span className="inline-block md:mt-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/60">
                  {row.metric}
                </span>
              </div>

              {viewMode !== "modern" && (
                <div
                  className={`${
                    viewMode === "legacy" ? "md:col-span-9" : "md:col-span-4"
                  } text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed rounded-xl p-3 bg-slate-50/80 dark:bg-[#0B1220] border border-slate-200/70 dark:border-slate-800`}
                >
                  <span className="text-[10px] font-semibold text-slate-400 block mb-1">
                    Manual Registers
                  </span>
                  {row.legacy}
                </div>
              )}

              {viewMode !== "legacy" && (
                <div
                  className={`${
                    viewMode === "modern" ? "md:col-span-9" : "md:col-span-5"
                  } flex items-start gap-2.5 text-xs sm:text-[13px] font-medium text-slate-800 dark:text-slate-100 leading-relaxed rounded-xl p-3 bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-800/50`}
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{row.modern}</span>
                </div>
              )}
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SpatialRolePortals() {
  const [selectedRole, setSelectedRole] = useState<string>(WORKSPACE_ROLES[0].role);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 perspective-[1200px]">
      {WORKSPACE_ROLES.map((item, idx) => {
        const RoleIcon = item.icon;
        const isFocused = selectedRole === item.role;
        return (
          <motion.div
            key={item.role}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-40px" }}
            transition={{ duration: 0.35, delay: idx * 0.05 }}
            whileHover={{ y: -4 }}
            onClick={() => setSelectedRole(item.role)}
            className={`group relative rounded-3xl p-6 bg-white dark:bg-[#0D1526] border transition-all duration-300 flex flex-col justify-between gap-5 cursor-pointer overflow-hidden ${
              isFocused
                ? "border-blue-600 dark:border-blue-500 shadow-[0_24px_48px_-20px_rgba(37,99,235,0.28)]"
                : "border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 shadow-sm"
            }`}
          >
            {/* Top gradient accent hairline */}
            <div
              className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${item.accent} transition-opacity ${
                isFocused ? "opacity-100" : "opacity-30 group-hover:opacity-80"
              }`}
            />

            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-950/70 border border-blue-200/70 dark:border-blue-800/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <RoleIcon className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {item.scope}
                </span>
              </div>

              <h3 className="text-base font-bold text-slate-950 dark:text-white tracking-tight">
                {item.role}
              </h3>

              <ul className="space-y-2 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400">
                {item.points.map((pt) => (
                  <li key={pt} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                {isFocused ? "Focused workspace" : "Role isolated"}
              </span>
              <Link
                href="/login"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                <span>Open portal</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}

export function SecurityGatePipeline() {
  const [activeGate, setActiveGate] = useState(3);

  return (
    <div className="space-y-10">
      {/* Interactive 4-Gate Pipeline */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>Click any approval gate (01 – 04) to trace day-end lock progression</span>
          <span className="px-2.5 py-1 rounded-full bg-blue-500/15 border border-blue-400/30 text-blue-300 font-medium">
            {APPROVAL_STAGES[activeGate]?.verification}
          </span>
        </div>

        {/* Continuous Progress Beam */}
        <div className="hidden lg:block relative h-1.5 rounded-full bg-slate-800 overflow-hidden">
          <motion.div
            animate={{ width: `${((activeGate + 1) / APPROVAL_STAGES.length) * 100}%` }}
            transition={{ type: "spring", stiffness: 260, damping: 28 }}
            className="h-full rounded-full bg-gradient-to-r from-blue-600 via-cyan-400 to-emerald-400"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 perspective-[1100px]">
          {APPROVAL_STAGES.map((stage, idx) => {
            const unlocked = idx <= activeGate;
            const current = idx === activeGate;
            return (
              <motion.button
                key={stage.step}
                type="button"
                suppressHydrationWarning
                whileHover={{ y: -3 }}
                onClick={() => setActiveGate(idx)}
                className={`text-left hinge-3d-gate p-5 rounded-2xl border flex flex-col justify-between gap-4 transition-all cursor-pointer ${
                  current
                    ? "bg-[#121C35] border-blue-400 shadow-[0_20px_44px_-18px_rgba(37,99,235,0.45)]"
                    : unlocked
                      ? "bg-[#0F172A] border-emerald-500/40"
                      : "bg-[#0B1222] border-slate-800/80 opacity-75 hover:opacity-100"
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-lg font-bold tabular-nums ${
                        current ? "text-cyan-300" : unlocked ? "text-emerald-400" : "text-slate-500"
                      }`}
                    >
                      {stage.step}
                    </span>
                    <span className="text-[11px] font-medium text-slate-400">{stage.actor}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-white">{stage.action}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{stage.detail}</p>
                </div>

                <div className="pt-2.5 border-t border-slate-800 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">Sign-off</span>
                  <span className={unlocked ? "text-emerald-400 font-semibold" : "text-slate-500"}>
                    {unlocked ? "Verified" : "Pending"}
                  </span>
                </div>
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Security Engineering Controls Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {SECURITY_CONTROLS.map((sec, idx) => {
          const SecIcon = sec.icon;
          return (
            <motion.div
              key={sec.title}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.3, delay: idx * 0.05 }}
              className="p-5 rounded-2xl bg-white/[0.035] hover:bg-white/[0.055] border border-white/10 transition-colors space-y-2.5"
            >
              <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-400/25 text-blue-400 flex items-center justify-center">
                <SecIcon className="w-4.5 h-4.5" />
              </div>
              <h4 className="text-sm font-semibold text-white">{sec.title}</h4>
              <p className="text-xs text-slate-400 leading-relaxed">{sec.desc}</p>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

export function FaqAccordionList() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <div className="space-y-3">
      {FAQS.map((item, idx) => {
        const isOpen = openIdx === idx;
        return (
          <div
            key={item.q}
            className={`rounded-2xl border transition-colors overflow-hidden ${
              isOpen
                ? "bg-blue-50/40 dark:bg-[#0D1526] border-blue-300 dark:border-blue-700/70"
                : "bg-white dark:bg-[#0B1220] border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
            }`}
          >
            <button
              type="button"
              suppressHydrationWarning
              aria-expanded={isOpen}
              onClick={() => setOpenIdx(isOpen ? null : idx)}
              className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
            >
              <span className="font-semibold text-sm sm:text-base text-slate-900 dark:text-white">
                {item.q}
              </span>
              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-transform duration-200 ${
                  isOpen
                    ? "bg-blue-600 text-white rotate-45"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                }`}
              >
                <Plus className="w-4 h-4" />
              </span>
            </button>

            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.22, ease: "easeInOut" }}
                  className="overflow-hidden"
                >
                  <p className="px-5 pb-5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.a}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

