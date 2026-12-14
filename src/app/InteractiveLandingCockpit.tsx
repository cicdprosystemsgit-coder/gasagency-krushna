"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Boxes,
  CheckCircle2,
  ChevronRight,
  Fuel,
  Lock,
  MapPin,
  ReceiptText,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  Truck,
} from "lucide-react";

type CockpitTabId = "godown" | "dispatch" | "ledger" | "audit";

const COCKPIT_TABS: Array<{
  id: CockpitTabId;
  label: string;
  icon: typeof Boxes;
  badge: string;
}> = [
  { id: "godown", label: "Godown & Stock", icon: Boxes, badge: "2,480 units" },
  { id: "dispatch", label: "Delivery Runsheets", icon: Truck, badge: "8 vehicles" },
  { id: "ledger", label: "Commercial Credit", icon: ReceiptText, badge: "₹1,42,850 due" },
  { id: "audit", label: "4-Stage Closing", icon: ShieldCheck, badge: "Verified" },
];

export default function InteractiveLandingCockpit() {
  const [activeTab, setActiveTab] = useState<CockpitTabId>("godown");
  const [selectedGateIdx, setSelectedGateIdx] = useState(3);
  const [notesCount500, setNotesCount500] = useState(14);
  const [notesCount200, setNotesCount200] = useState(18);
  const drawerPreviewTotal = notesCount500 * 500 + notesCount200 * 200;

  return (
    <div className="w-full max-w-6xl mx-auto perspective-[1600px]">
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-60px" }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="rounded-3xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-[#0D1526] shadow-[0_28px_70px_-20px_rgba(15,23,42,0.16)] dark:shadow-[0_28px_70px_-20px_rgba(0,0,0,0.75)] overflow-hidden"
      >
        {/* Top Workspace Chrome */}
        <div className="px-4 py-3 bg-[#171E2C] dark:bg-[#0B1220] border-b border-slate-700/70 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <div className="flex gap-1.5" aria-hidden="true">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF5F56] inline-block" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#FFBD2E] inline-block" />
              <span className="w-2.5 h-2.5 rounded-full bg-[#27C93F] inline-block" />
            </div>
            <span className="text-slate-200 font-semibold text-xs ml-1 hidden sm:inline">
              GasAgency Pro Workspace
            </span>
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live Sync Preview
            </span>
            <span className="text-slate-400 hidden md:inline">Morning Dispatch Shift</span>
          </div>
        </div>

        {/* Spring-Animated Tab Switcher */}
        <div className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-[#0B1220] px-3 sm:px-4 pt-2.5 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          {COCKPIT_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                suppressHydrationWarning
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex items-center gap-2 px-3.5 py-2.5 rounded-t-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? "text-blue-600 dark:text-blue-400 bg-white dark:bg-[#0D1526]"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-slate-800/40"
                }`}
              >
                <Icon className="w-4 h-4 relative z-10" />
                <span className="relative z-10">{tab.label}</span>
                <span
                  className={`relative z-10 hidden lg:inline-block text-[11px] px-2 py-0.5 rounded-md font-medium ${
                    isActive
                      ? "bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800"
                      : "bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {tab.badge}
                </span>
                {isActive && (
                  <motion.div
                    layoutId="cockpit-active-tab-line"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 dark:bg-blue-400"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Cockpit Animated Content Stage */}
        <div className="p-4 sm:p-6 bg-white dark:bg-[#0D1526] min-h-[375px]">
          <AnimatePresence mode="wait">
            {activeTab === "godown" && (
              <motion.div
                key="godown"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22 }}
                className="space-y-4"
              >
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {[
                    {
                      label: "14.2kg Domestic (Full)",
                      val: "1,240",
                      sub: "+450 plant inward",
                      pct: 84,
                      bar: "bg-blue-600",
                      color: "text-blue-600 dark:text-blue-400",
                      bg: "bg-blue-50/70 dark:bg-blue-950/25 border-blue-200/70 dark:border-blue-900/50",
                    },
                    {
                      label: "14.2kg Empty Yard",
                      val: "382",
                      sub: "Ready for plant truck",
                      pct: 48,
                      bar: "bg-amber-500",
                      color: "text-amber-600 dark:text-amber-400",
                      bg: "bg-amber-50/70 dark:bg-amber-950/25 border-amber-200/70 dark:border-amber-900/50",
                    },
                    {
                      label: "19kg Commercial",
                      val: "418",
                      sub: "Hotel & kitchen stock",
                      pct: 68,
                      bar: "bg-emerald-600",
                      color: "text-emerald-600 dark:text-emerald-400",
                      bg: "bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200/70 dark:border-emerald-900/50",
                    },
                    {
                      label: "Defective Quarantined",
                      val: "14",
                      sub: "Logged with serial no.",
                      pct: 12,
                      bar: "bg-rose-500",
                      color: "text-rose-600 dark:text-rose-400",
                      bg: "bg-rose-50/70 dark:bg-rose-950/25 border-rose-200/70 dark:border-rose-900/50",
                    },
                  ].map((k) => (
                    <div
                      key={k.label}
                      className={`p-3.5 rounded-2xl border transition-transform hover:-translate-y-0.5 ${k.bg}`}
                    >
                      <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        {k.label}
                      </p>
                      <p className={`text-2xl font-bold tracking-tight tabular-nums mt-1 ${k.color}`}>
                        {k.val}
                      </p>
                      <div className="w-full h-1.5 rounded-full bg-white/80 dark:bg-slate-800 mt-2 overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${k.pct}%` }}
                          transition={{ duration: 0.55, ease: "easeOut" }}
                          className={`h-full rounded-full ${k.bar}`}
                        />
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 flex items-center gap-1">
                        <TrendingUp className="w-3 h-3 text-emerald-500 shrink-0" />
                        <span>{k.sub}</span>
                      </p>
                    </div>
                  ))}
                </div>

                <div className="border border-slate-200/85 dark:border-slate-800 rounded-2xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#0B1220] border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Fuel className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Godown Vehicle Gate Registry
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      Real-time inward / outward sync
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                    {[
                      {
                        truck: "GJ-06-AX-8912",
                        driver: "Baldev Singh",
                        type: "Plant Delivery (Inbound)",
                        inCount: "450 Full",
                        outCount: "450 Empty",
                        status: "Verified & Stocked",
                      },
                      {
                        truck: "GJ-06-BT-4421",
                        driver: "Ramesh Solanki",
                        type: "Sub-Depot Transfer",
                        inCount: "120 Empty",
                        outCount: "120 Full",
                        status: "Verified & Stocked",
                      },
                    ].map((row) => (
                      <div
                        key={row.truck}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-blue-50/35 dark:hover:bg-slate-900/50 transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-semibold text-[11px] text-slate-700 dark:text-slate-300 shrink-0">
                            TRK
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                                {row.truck}
                              </span>
                              <span className="text-slate-400">·</span>
                              <span className="text-slate-600 dark:text-slate-400">{row.driver}</span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{row.type}</p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between sm:justify-end gap-3">
                          <div className="text-xs tabular-nums">
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                              {row.inCount}
                            </span>
                            <span className="text-slate-400 mx-1">/</span>
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">
                              {row.outCount}
                            </span>
                          </div>
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                            <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                            {row.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === "dispatch" && (
              <motion.div
                key="dispatch"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22 }}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {[
                    {
                      boy: "Vikram Sharma",
                      vehicle: "Bolero Pik-Up 04",
                      area: "Sector 14 to 22",
                      progress: "38 / 42 Delivered",
                      pct: 90,
                      cash: "₹34,580",
                      online: "₹8,240",
                    },
                    {
                      boy: "Mahesh Verma",
                      vehicle: "Tempo RJ-14",
                      area: "Industrial Zone & Hotels",
                      progress: "24 / 25 Delivered",
                      pct: 96,
                      cash: "₹52,800",
                      online: "₹14,000",
                    },
                    {
                      boy: "Sunil Rawat",
                      vehicle: "Three-Wheeler 02",
                      area: "Old City Market",
                      progress: "40 / 40 Delivered",
                      pct: 100,
                      cash: "₹38,200",
                      online: "₹6,150",
                    },
                  ].map((v) => (
                    <div
                      key={v.boy}
                      className="p-4 rounded-2xl border border-slate-200/85 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1220] hover:border-blue-300 dark:hover:border-blue-700/70 transition"
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="font-semibold text-xs text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                          <Smartphone className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          {v.boy}
                        </span>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-lg bg-blue-100/80 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300">
                          {v.vehicle}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mb-3">
                        <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                        {v.area}
                      </p>
                      <div className="space-y-2 text-xs">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-500 dark:text-slate-400">Run Progress</span>
                          <span className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                            {v.progress}
                          </span>
                        </div>
                        <div className="w-full bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${v.pct}%` }}
                            transition={{ duration: 0.55, ease: "easeOut" }}
                            className="bg-blue-600 h-full rounded-full"
                          />
                        </div>
                        <div className="pt-2 flex justify-between text-[11px] border-t border-slate-200/80 dark:border-slate-800 tabular-nums">
                          <span className="text-slate-500 dark:text-slate-400">
                            Cash: <strong className="text-slate-900 dark:text-white">{v.cash}</strong>
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            UPI: <strong className="text-emerald-600 dark:text-emerald-400">{v.online}</strong>
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="p-3.5 rounded-2xl bg-blue-50/75 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/50 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-blue-950 dark:text-blue-200">
                        Doorstep Collection &amp; Empty Return Accounting
                      </p>
                      <p className="text-[11px] text-blue-800/80 dark:text-blue-300">
                        Field staff record cash vs UPI receipts and customer empty dues right on their mobile trip view.
                      </p>
                    </div>
                  </div>
                  <span className="hidden sm:inline-block text-[11px] text-blue-700 dark:text-blue-400 font-semibold shrink-0">
                    GPS Tracked
                  </span>
                </div>
              </motion.div>
            )}

            {activeTab === "ledger" && (
              <motion.div
                key="ledger"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22 }}
                className="space-y-4"
              >
                <div className="border border-slate-200/85 dark:border-slate-800 rounded-2xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#0B1220] border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Commercial Accounts Credit Ledger (Udhari)
                    </span>
                    <span className="text-xs text-rose-600 dark:text-rose-400 font-semibold tabular-nums">
                      Sample Outstanding: ₹1,42,850
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                    {[
                      {
                        client: "Grand Heritage Hotel & Banquet",
                        cylinders: "12 x 19kg Commercial",
                        balance: "₹48,600",
                        dueDays: "12 days overdue",
                        status: "Follow-up Sent",
                        statusColor:
                          "text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800",
                      },
                      {
                        client: "Shree Ganesh Sweets & Caterers",
                        cylinders: "8 x 19kg Commercial",
                        balance: "₹32,400",
                        dueDays: "Due Tomorrow",
                        status: "Invoice Issued",
                        statusColor:
                          "text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800",
                      },
                      {
                        client: "Highway King Restaurant",
                        cylinders: "15 x 19kg Commercial",
                        balance: "₹61,850",
                        dueDays: "Cleared via NEFT",
                        status: "Reconciled",
                        statusColor:
                          "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800",
                      },
                    ].map((row) => (
                      <div
                        key={row.client}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors"
                      >
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{row.client}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{row.cylinders}</p>
                        </div>
                        <div className="flex items-center justify-between sm:justify-end gap-4 sm:text-right">
                          <div>
                            <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 tabular-nums">
                              {row.balance}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{row.dueDays}</p>
                          </div>
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${row.statusColor}`}>
                            {row.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Every commercial refill invoice links directly to customer credit balances and HSN-aware GST tax summaries.
                </p>
              </motion.div>
            )}

            {activeTab === "audit" && (
              <motion.div
                key="audit"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22 }}
                className="space-y-4"
              >
                <div className="p-4 rounded-2xl border border-slate-200/85 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B1220]">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Click any gate to inspect sign-off or test live note counter
                    </span>
                    <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800">
                      Live Note Tally: ₹{drawerPreviewTotal.toLocaleString("en-IN")}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    {[
                      {
                        step: "Step 1",
                        title: "Field Staff Close",
                        desc: "Delivery personnel submit delivered cylinder counts, empties, and UPI/cash totals.",
                        status: "Submitted",
                      },
                      {
                        step: "Step 2",
                        title: "Cashier Note Tally",
                        desc: "Counter cashier counts physical denominations and reconciles with shift receipts.",
                        status: "Matched",
                      },
                      {
                        step: "Step 3",
                        title: "Godown & Manager Check",
                        desc: "Physical yard stock and inward plant passes are balanced against dispatch logs.",
                        status: "Verified",
                      },
                      {
                        step: "Step 4",
                        title: "Owner Final Lock",
                        desc: "Admin approves consolidated records, preventing unverified edits to closed months.",
                        status: "Locked",
                      },
                    ].map((s, idx) => {
                      const active = selectedGateIdx === idx;
                      return (
                        <button
                          key={s.step}
                          type="button"
                          onClick={() => setSelectedGateIdx(idx)}
                          className={`text-left p-3.5 rounded-xl border transition-all flex flex-col justify-between cursor-pointer ${
                            active
                              ? "border-blue-600 dark:border-blue-500 bg-blue-50/40 dark:bg-blue-950/30 shadow-xs"
                              : "border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-[#0D1526] hover:border-slate-300"
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between mb-1.5">
                              <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                                {s.step}
                              </span>
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                            </div>
                            <p className="text-xs font-semibold text-slate-900 dark:text-white mb-1">{s.title}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed mb-3">
                              {s.desc}
                            </p>
                          </div>
                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
                            <span className="text-slate-400">Gate status</span>
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400">{s.status}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Interactive Mini Denomination Counter */}
                  <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-3 flex-wrap">
                      <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                        ₹500 ×
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={notesCount500}
                          onChange={(e) => setNotesCount500(Math.max(0, Number(e.target.value) || 0))}
                          className="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white tabular-nums"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                        ₹200 ×
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={notesCount200}
                          onChange={(e) => setNotesCount200(Math.max(0, Number(e.target.value) || 0))}
                          className="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white tabular-nums"
                        />
                      </label>
                    </div>
                    <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white tabular-nums">
                      <span>Cash Drawer Bundle:</span>
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                        ₹{drawerPreviewTotal.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-[#0F172A] text-slate-200 text-xs flex flex-wrap items-center justify-between gap-2 border border-slate-800">
                  <span className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-blue-400 shrink-0" />
                    Only reconciled and approved sheets advance into Monthly Master Records and Tax Exports.
                  </span>
                  <span className="text-[11px] text-slate-400">Audit logged per user</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer Strip */}
        <div className="px-4 py-3 bg-slate-50/90 dark:bg-[#0B1220] border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              PostgreSQL Row-Level Tenant Isolation
            </span>
            <span className="hidden md:inline text-slate-400">·</span>
            <span className="hidden md:inline">Multi-branch ready</span>
          </div>
          <div className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
            <span>Switch tabs above to explore module flows</span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
          </div>
        </div>
      </motion.div>
    </div>
  );
}
