"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  PackageCheck,
  Pause,
  Play,
  ShieldCheck,
  Truck,
  UserCheck,
  Wallet,
} from "lucide-react";

interface StoryStep {
  num: string;
  time: string;
  title: string;
  realTimeStory: string;
  image: string;
  imageCaption: string;
  capabilities: string[];
  outcomeLabel: string;
  outcomeValue: string;
  handoff: string;
}

interface RoleStorySpec {
  id: "delivery" | "godown" | "staff" | "cashier" | "manager" | "admin";
  label: string;
  shortLabel: string;
  personaName: string;
  personaTag: string;
  icon: typeof Truck;
  steps: StoryStep[];
}

const ROLE_STORIES: RoleStorySpec[] = [
  {
    id: "delivery",
    label: "Delivery Executive",
    shortLabel: "Delivery",
    personaName: "Vikram — Route Rider",
    personaTag: "Mobile Field App (Hindi & English)",
    icon: Truck,
    steps: [
      {
        num: "01",
        time: "07:15 AM",
        title: "Morning Check-In & Cylinder Load Request",
        realTimeStory:
          "Vikram reaches the godown yard, marks his morning attendance from his phone via GPS, and requests 42 cylinders (36 Domestic + 6 Commercial) for his Shastri Nagar route—zero paper chits.",
        image: "/images/landing/chapters/ch-delivery-1.jpg",
        imageCaption:
          "GPS depot punch-in within 35m yard boundary plus 36 domestic & 6 commercial load request.",
        capabilities: ["GPS Attendance Punch", "Morning Cylinder Request"],
        outcomeLabel: "Tempo Load Approved",
        outcomeValue: "42 Cylinders Assigned",
        handoff: "Sent to Godown Keeper",
      },
      {
        num: "02",
        time: "10:30 AM",
        title: "Doorstep Refill, UPI QR & Pending Empties",
        realTimeStory:
          "At Mr. Joshi's house gate, Vikram delivers a full cylinder, collects a ₹915 UPI scan right on his app, and logs when a neighbor keeps a temporary spare cylinder due for evening pickup.",
        image: "/images/landing/chapters/ch-delivery-2.jpg",
        imageCaption:
          "Doorstep 14.2kg swap with verified ₹915 UPI QR receipt separating digital vs cash money.",
        capabilities: ["Cash vs UPI Split Entry", "Pending Empty Tracking"],
        outcomeLabel: "Customer Receipt",
        outcomeValue: "Cash & UPI Separated",
        handoff: "Syncs Live with Counter",
      },
      {
        num: "03",
        time: "05:10 PM",
        title: "Evening Tempo Closing & Credit Tagging",
        realTimeStory:
          "Back at the agency, Vikram submits his unsold full cylinders, 39 collected empties, one hotel credit refill, and his diesel fuel slip directly in the app for instant reconciliation.",
        image: "/images/landing/chapters/ch-delivery-3.jpg",
        imageCaption:
          "Yard return sheet matching 39 empties, 2 unsold full units, and uploaded diesel fuel bill.",
        capabilities: ["Trip Closing Summary", "Customer Credit Booking", "Fuel Bill Upload"],
        outcomeLabel: "Day Trip Balance",
        outcomeValue: "Cash + Empties Verified",
        handoff: "Forwarded to Counter Cashier",
      },
      {
        num: "04",
        time: "Month End",
        title: "Attendance Streak, Salary Slip & Leave Request",
        realTimeStory:
          "At the end of the month, Vikram checks his delivery count history, views his transparent salary statement with advance deductions, and requests next week's festival leave in one tap.",
        image: "/images/landing/chapters/ch-delivery-4.jpg",
        imageCaption:
          "Monthly rider performance trend chart, approved leave schedule, and net ₹18,450 salary slip.",
        capabilities: ["Monthly Delivery Summary", "Salary & Advance Slip", "Fast PIN Lock"],
        outcomeLabel: "Transparent Payout",
        outcomeValue: "Full Attendance & Leave",
        handoff: "Owner Approves Payout",
      },
    ],
  },
  {
    id: "godown",
    label: "Godown Keeper",
    shortLabel: "Godown",
    personaName: "Ramesh — Depot In-Charge",
    personaTag: "Yard Inventory & Gate Pass",
    icon: PackageCheck,
    steps: [
      {
        num: "01",
        time: "06:30 AM",
        title: "Plant Truck Arrival & Morning Gate Register",
        realTimeStory:
          "As the bottling plant truck backs into Bay 1 with 450 filled cylinders, Ramesh enters the truck number, logs full cylinders received vs empty cylinders loaded back to plant, and updates opening yard stock.",
        image: "/images/landing/chapters/ch-godown-1.jpg",
        imageCaption:
          "Morning bottling plant lorry arrival adding +450 full cylinders and reconciling empty returns.",
        capabilities: ["Plant Truck Inward Entry", "5kg, 14.2kg, 19kg & 47kg Stock"],
        outcomeLabel: "Live Depot Balance",
        outcomeValue: "+450 Full / -450 Empty",
        handoff: "Opening Stock Live",
      },
      {
        num: "02",
        time: "07:45 AM",
        title: "Approve Tempo Requests & Flag Faulty Valves",
        realTimeStory:
          "Ramesh reviews loading requests from 8 delivery tempos on one screen, releases filled cylinders accurately onto each vehicle, and separates leaking cylinders with serial logs.",
        image: "/images/landing/chapters/ch-godown-2.jpg",
        imageCaption:
          "Approving morning tempo load requests while quarantining defective valve units separately.",
        capabilities: ["Driver Request Approval", "Defective Valve Quarantine"],
        outcomeLabel: "Zero Gate Leaks",
        outcomeValue: "8 Vehicles Dispatched",
        handoff: "Vehicles Tracked on Road",
      },
      {
        num: "03",
        time: "05:30 PM",
        title: "Vehicle Empty Return vs Computer Stock Audit",
        realTimeStory:
          "When delivery tempos return in the evening, Ramesh counts physical empties unloaded in the yard. The system checks Allocated = Delivered + Empties + Full immediately to guarantee zero discrepancy.",
        image: "/images/landing/chapters/ch-godown-3.jpg",
        imageCaption:
          "Physical bay count (584 Full / 412 Empty) verified against Daily Sheet conservation math.",
        capabilities: ["Empty Return Intake", "Physical vs Computer Match"],
        outcomeLabel: "Yard Audit Check",
        outcomeValue: "0 Cylinder Shortage",
        handoff: "Reviewed by Manager",
      },
      {
        num: "04",
        time: "07:00 PM",
        title: "Godown Day-End Closure & Yard Bills",
        realTimeStory:
          "Ramesh closes the physical yard count, scans his signed plant challan PDF into cloud storage, and locks his godown handover sheet with a complete audit trail.",
        image: "/images/landing/chapters/ch-godown-4.jpg",
        imageCaption:
          "Shutter closed at 8 PM with signed plant delivery challan PDF archived safely in Drive vault.",
        capabilities: ["Godown Day-End Sign-Off", "Cloud PDF Receipt Storage"],
        outcomeLabel: "Handover Complete",
        outcomeValue: "Signed Off for Shift",
        handoff: "Locks Daily Stock Ledger",
      },
    ],
  },
  {
    id: "staff",
    label: "Office Billing Staff",
    shortLabel: "Office Staff",
    personaName: "Ananya — Customer Desk Executive",
    personaTag: "Front Counter, Regulators & B2B GST",
    icon: FileSpreadsheet,
    steps: [
      {
        num: "01",
        time: "09:30 AM",
        title: "Walk-In Bonding, New Connection & Regulators",
        realTimeStory:
          "When Mrs. Priya Sharma visits the counter for a safe pressure regulator replacement and refill, Ananya generates her verified digital receipt in 30 seconds while assisting her personally at the desk.",
        image: "/images/landing/chapters/ch-staff-1.jpg",
        imageCaption:
          "Ananya helping walk-in customer Priya Sharma with her regulator upgrade & verified tablet receipt.",
        capabilities: ["Walk-In Counter Sales", "New Connection & Regulator Logs"],
        outcomeLabel: "Customer Experience",
        outcomeValue: "30-Sec Digital Receipt",
        handoff: "Customer Trust Built",
      },
      {
        num: "02",
        time: "12:15 PM",
        title: "Hotel & Bakery 19kg Commercial GST Billing",
        realTimeStory:
          "A local banquet manager calls for 14 commercial 19kg and 2 industrial 47kg cylinders. Ananya issues an HSN-2711 GST tax invoice and posts approved 15-day credit terms automatically.",
        image: "/images/landing/chapters/ch-staff-2.jpg",
        imageCaption:
          "HSN 2711 commercial GST invoice for 19kg & 47kg cylinders synced directly with credit ledger.",
        capabilities: ["Commercial 19kg & 47kg Billing", "HSN GST Invoice Export"],
        outcomeLabel: "Compliance Ready",
        outcomeValue: "Auto GST & Credit Sync",
        handoff: "Synced with Udhari Khata",
      },
      {
        num: "03",
        time: "03:00 PM",
        title: "Customer Directory & Credit Follow-Up",
        realTimeStory:
          "Using the consumer & B2B directory, Ananya checks overdue aging for hotels and bakeries and shares itemised cylinder ledger statements with one click so dues clear cleanly.",
        image: "/images/landing/chapters/ch-staff-3.jpg",
        imageCaption:
          "Live customer KYC directory paired with one-tap itemised credit statement generation.",
        capabilities: ["Customer Ledger Statements", "Bulk Customer Import"],
        outcomeLabel: "Faster Collections",
        outcomeValue: "Clear Credit Aging View",
        handoff: "Settlements to Cashier",
      },
      {
        num: "04",
        time: "06:15 PM",
        title: "Counter Cash Totals & Office Expense Archive",
        realTimeStory:
          "Before closing, Ananya reconciles all ₹28,450 walk-in cylinder and regulator sales directly into the Daily Sheet alongside utility expense vouchers without manual re-entry.",
        image: "/images/landing/chapters/ch-staff-4.jpg",
        imageCaption:
          "Front-counter walk-in sales & utility expense bills pushed directly into Daily Sheet closing.",
        capabilities: ["Counter Sheet Reconciliation", "Monthly Billing Records"],
        outcomeLabel: "Clean Counter Close",
        outcomeValue: "Ready for Audit Check",
        handoff: "Passed to Cashier",
      },
    ],
  },
  {
    id: "cashier",
    label: "Counter Cashier",
    shortLabel: "Cashier",
    personaName: "Sandeep — Head Cashier",
    personaTag: "Denomination Safe & Collections",
    icon: Wallet,
    steps: [
      {
        num: "01",
        time: "11:00 AM",
        title: "Customer Udhari Receipts & NEFT Settlement",
        realTimeStory:
          "Throughout the afternoon, Sandeep logs cash, UPI QR, and NEFT hotel collections—keeping drawer cash and digital bank rows separated with instant credit balance drops.",
        image: "/images/landing/chapters/ch-cashier-1.jpg",
        imageCaption:
          "Separated Cash, UPI QR, and NEFT incoming payment streams updating bank & drawer books.",
        capabilities: ["Credit Payment Receipts", "Cash, UPI & Bank Mode Split"],
        outcomeLabel: "Live Receivable Drop",
        outcomeValue: "Instant Balance Update",
        handoff: "Updates Bank Ledger",
      },
      {
        num: "02",
        time: "05:45 PM",
        title: "Note-by-Note Denomination Verification",
        realTimeStory:
          "When riders check in, Sandeep counts exact ₹500, ₹200, ₹100, and coin bundles against each driver's trip total—spotting a counting slip in seconds instead of late at night.",
        image: "/images/landing/chapters/ch-cashier-2.jpg",
        imageCaption:
          "Counting ₹500, ₹200 & ₹100 bundles note-by-note inside the ₹1,84,250 denomination calculator.",
        capabilities: ["Denomination Currency Counter", "Driver Cash Verification"],
        outcomeLabel: "Cash Accuracy",
        outcomeValue: "10-Min Evening Tally",
        handoff: "Zero Cash Shortage",
      },
      {
        num: "03",
        time: "06:45 PM",
        title: "Staff Expense Vouchers & Credit Adjustments",
        realTimeStory:
          "Sandeep cross-checks approved diesel slips, loader loading pay, and hotel credit deductions against drawer outflow so every physical rupee matches safe math.",
        image: "/images/landing/chapters/ch-cashier-3.jpg",
        imageCaption:
          "Reconciling approved diesel & helper vouchers plus B2B credit deductions before safe close.",
        capabilities: ["Petty Cash Verification", "Credit Adjustment Matching"],
        outcomeLabel: "Safe Reconciliation",
        outcomeValue: "Ledger = Safe Cash",
        handoff: "Ready for Manager Review",
      },
      {
        num: "04",
        time: "07:15 PM",
        title: "Bank Deposit Prep & Final Drawer Sign-Off",
        realTimeStory:
          "Cashier totals flow straight into the Daily Cash Sheet ready for safe lock and Manager review—turning chaotic late-night accounting into a predictable 15-minute routine.",
        image: "/images/landing/chapters/ch-cashier-4.jpg",
        imageCaption:
          "Sealed denomination totals signed off by Cashier and queued for Manager stage review.",
        capabilities: ["Daily Sheet Cash Lock", "Salary & Personal Slip View"],
        outcomeLabel: "Shift Locked Cleanly",
        outcomeValue: "Forwarded to Manager",
        handoff: "Stage 2 Cleared",
      },
    ],
  },
  {
    id: "manager",
    label: "Operations Manager",
    shortLabel: "Manager",
    personaName: "Arjun — Operations Manager",
    personaTag: "Fleet Dispatch, Audit & Team Governance",
    icon: UserCheck,
    steps: [
      {
        num: "01",
        time: "08:00 AM",
        title: "Morning Route Planning & Fleet Diesel Tracking",
        realTimeStory:
          "Arjun assigns 5 agency tempos across city sectors, reserves stock for banquet orders, and tracks diesel fuel logs, insurance dates, and servicing intervals on one fleet planner.",
        image: "/images/landing/chapters/ch-manager-1.jpg",
        imageCaption:
          "Sector route planner allocating 5 tempos across North, Market, and Station sectors.",
        capabilities: ["Vehicle Route Planning", "Fuel & Maintenance Alerts"],
        outcomeLabel: "Fleet Readiness",
        outcomeValue: "All Vehicles Scheduled",
        handoff: "Synced with Godown",
      },
      {
        num: "02",
        time: "01:30 PM",
        title: "Live Yard Balance & B2B Commercial Audit",
        realTimeStory:
          "Between shifts, Arjun checks buffer stock health (640 units live), 18 scheduled commercial trips, and flagged overdue hotel invoices without calling drivers or clerks.",
        image: "/images/landing/chapters/ch-manager-2.jpg",
        imageCaption:
          "Single-glance floor dashboard displaying godown buffer stock, hotel trips & credit alerts.",
        capabilities: ["Minimum Stock Alerts", "Leave & Expense Approvals"],
        outcomeLabel: "Zero Stockout Risk",
        outcomeValue: "Timely Plant Indents",
        handoff: "Smooth Midday Flow",
      },
      {
        num: "03",
        time: "07:00 PM",
        title: "Cross-Checking Daily Sheet Conservation Math",
        realTimeStory:
          "Arjun audits every 14.2kg, 19kg, and 5kg cylinder dispatched against deliveries, returned empties, and unsold units to verify exact 100% Allocated = Delivered + Full conservation.",
        image: "/images/landing/chapters/ch-manager-3.jpg",
        imageCaption:
          "Master Daily Sheet audit verifying Allocated = Delivered + Unsold Full across all sizes.",
        capabilities: ["Daily Sheet Math Verification", "Closing Shortage Checks"],
        outcomeLabel: "Audit Pre-Check",
        outcomeValue: "100% Reconciled Day",
        handoff: "Queued for Owner Lock",
      },
      {
        num: "04",
        time: "Monthly Cycle",
        title: "Team Attendance & Monthly Payroll Preparation",
        realTimeStory:
          "Before salary day, Arjun clears employee leave requests, fuel overrides, and salary advances across 14 active staff members so monthly payouts reconcile cleanly.",
        image: "/images/landing/chapters/ch-manager-4.jpg",
        imageCaption:
          "Approval queue for staff leave & diesel overrides linked directly to ₹2,48,600 payroll sheet.",
        capabilities: ["Team Attendance Review", "Salary Sheet Preparation"],
        outcomeLabel: "Error-Free Payroll",
        outcomeValue: "Verified Staff Register",
        handoff: "Signed by Owner",
      },
    ],
  },
  {
    id: "admin",
    label: "Agency Owner",
    shortLabel: "Owner",
    personaName: "Rajendra — Agency Distributor",
    personaTag: "Master P&L, Treasury, Tax & Security",
    icon: ShieldCheck,
    steps: [
      {
        num: "01",
        time: "Morning Brief",
        title: "Multi-Branch P&L & Product Margin Clarity",
        realTimeStory:
          "Instead of chasing 4 physical registers, Rajendra inspects a single executive pulse showing monthly net profit trajectory and product margin splits across branches in two minutes.",
        image: "/images/landing/chapters/ch-admin-1.jpg",
        imageCaption:
          "Executive margin curve & domestic/commercial contribution mix consolidated across branches.",
        capabilities: ["Product-Wise Profit Margin", "Multi-Branch Control"],
        outcomeLabel: "Executive Visibility",
        outcomeValue: "Real-Time Daily Net Profit",
        handoff: "Branch Health Clear",
      },
      {
        num: "02",
        time: "Weekly Treasury",
        title: "Oil Company Payments, Banks & Tax Summary",
        realTimeStory:
          "Rajendra reconciles official Indane/BPCL load payments, agency bank transfers, and annual GST/ITR audit packs—exporting CA-ready PDF and Excel workbooks in one click.",
        image: "/images/landing/chapters/ch-admin-2.jpg",
        imageCaption:
          "Synced ₹12,40,000 supplier treasury ledger with 1-click PDF/Excel CA tax export packs.",
        capabilities: ["Agency & Personal Bank Sync", "Tax & ITR Audit Export"],
        outcomeLabel: "Audit & CA Ready",
        outcomeValue: "1-Click PDF & Excel",
        handoff: "Simplifies Tax Season",
      },
      {
        num: "03",
        time: "07:45 PM",
        title: "Final Daily Approval & Tamper-Proof Month Lock",
        realTimeStory:
          "With Stage 4 digital sign-off, Rajendra locks verified daily books and completed months—guaranteeing zero unapproved backdating across yard stock or safe cash.",
        image: "/images/landing/chapters/ch-admin-3.jpg",
        imageCaption:
          "Stage 4 permanent padlock sealing verified stock & cash sheets with full audit log proof.",
        capabilities: ["Final Approval Sign-Off", "Permanent Month Lock"],
        outcomeLabel: "100% Integrity",
        outcomeValue: "Tamper-Proof Ledgers",
        handoff: "Zero Backdated Edits",
      },
      {
        num: "04",
        time: "Anytime Governance",
        title: "Custom Staff Permissions, Cloud PDFs & 2FA",
        realTimeStory:
          "Rajendra sets granular access permissions per employee role, stores scanned expense PDFs inside isolated Google Drive storage, and secures bank views with authenticator 2FA.",
        image: "/images/landing/chapters/ch-admin-4.jpg",
        imageCaption:
          "Granular per-role permission matrix protecting treasury views with isolated Drive & 2FA.",
        capabilities: ["Per-User Permission Control", "2FA & Drive Receipt Vault"],
        outcomeLabel: "Zero-Trust Control",
        outcomeValue: "Protected Agency Data",
        handoff: "Complete Peace of Mind",
      },
    ],
  },
];

export function LandingScrollStory3D() {
  const runwayRef = useRef<HTMLDivElement>(null);
  const stickyStageRef = useRef<HTMLDivElement>(null);
  const touchStartX = useRef<number | null>(null);

  const [roleIdx, setRoleIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);
  const [hoverPaused, setHoverPaused] = useState(false);
  const [scrollTiltDeg, setScrollTiltDeg] = useState({ rx: 1.5, ry: -3.5 });

  const activeRole = ROLE_STORIES[roleIdx] ?? ROLE_STORIES[0];
  const activeStep = activeRole.steps[stepIdx] ?? activeRole.steps[0];
  const totalSteps = activeRole.steps.length;
  const RoleIcon = activeRole.icon;

  // Compute exact sticky runway scroll bounds (supports bidirectional forward & backward scrub)
  const getRunwayMetrics = () => {
    const runwayEl = runwayRef.current;
    if (!runwayEl) return null;
    const rect = runwayEl.getBoundingClientRect();
    const stickyH = stickyStageRef.current?.offsetHeight || Math.max(480, window.innerHeight - 72);
    const pinTop = 68; // aligns right below LandingHeader (4rem)
    const pinnedDistance = Math.max(1, rect.height - stickyH);
    return { rect, pinTop, pinnedDistance };
  };

  // Bidirectional scroll-pinned chapter progression (lg+)
  useEffect(() => {
    let rafId = 0;

    const updateFromScroll = () => {
      rafId = 0;
      if (window.innerWidth < 1024) return;
      const m = getRunwayMetrics();
      if (!m) return;

      const raw = (m.pinTop - m.rect.top) / m.pinnedDistance;
      const progress = Math.min(1, Math.max(0, raw));
      setScrollProgress(progress);

      const nextStep = Math.min(
        totalSteps - 1,
        Math.max(0, Math.floor(progress * totalSteps - 0.0001))
      );
      setStepIdx((prev) => (prev === nextStep ? prev : nextStep));

      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const ry = Number((-4.5 + progress * 9).toFixed(2));
        const rx = Number((2.2 - Math.sin(progress * Math.PI) * 3.2).toFixed(2));
        setScrollTiltDeg({ rx, ry });
      }
    };

    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateFromScroll);
    };

    updateFromScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [totalSteps]);

  // Optional auto-play walkthrough (only runs when user clicks Auto-play)
  useEffect(() => {
    if (!autoPlay || hoverPaused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setStepIdx((prev) => (prev + 1) % totalSteps);
    }, 3800);
    return () => window.clearInterval(timer);
  }, [autoPlay, hoverPaused, totalSteps]);

  const scrollToStep = (idx: number) => {
    const clamped = Math.min(totalSteps - 1, Math.max(0, idx));
    setStepIdx(clamped);
    if (window.innerWidth >= 1024) {
      const m = getRunwayMetrics();
      if (m) {
        const targetP = (clamped + 0.45) / totalSteps;
        const targetY = window.scrollY + m.rect.top - m.pinTop + targetP * m.pinnedDistance;
        window.scrollTo({ top: Math.max(0, targetY), behavior: "smooth" });
      }
    }
  };

  const selectRole = (idx: number) => {
    setRoleIdx(idx);
    scrollToStep(0);
  };

  return (
    <div
      className="space-y-4 lg:space-y-0"
      onMouseEnter={() => setHoverPaused(true)}
      onMouseLeave={() => setHoverPaused(false)}
      onFocusCapture={() => setHoverPaused(true)}
      onBlurCapture={() => setHoverPaused(false)}
    >
      {/* ── Mobile Role Selector Dock (< lg; Desktop renders its dock inside sticky stage) ── */}
      <div
        role="tablist"
        aria-label="Indian LPG agency team roles"
        className="flex lg:hidden items-center gap-2 overflow-x-auto pb-1.5 scrollbar-none"
      >
        {ROLE_STORIES.map((role, idx) => {
          const RIcon = role.icon;
          const isSelected = idx === roleIdx;
          return (
            <button
              key={`mob-tab-${role.id}`}
              type="button"
              suppressHydrationWarning
              role="tab"
              aria-selected={isSelected}
              onClick={() => selectRole(idx)}
              className={`relative inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer shrink-0 border ${
                isSelected
                  ? "text-white border-transparent bg-slate-900 dark:bg-blue-600 shadow-sm"
                  : "bg-white dark:bg-[#0D1526] text-slate-700 dark:text-slate-300 border-slate-200/90 dark:border-slate-800"
              }`}
            >
              <RIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{role.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* ── Desktop Bidirectional Scroll-Pinned Sticky Stage (lg+) ── */}
      <div ref={runwayRef} className="hidden lg:block relative h-[320vh]">
        <div
          ref={stickyStageRef}
          className="sticky top-[4.25rem] h-[calc(100vh-4.5rem)] flex flex-col justify-center gap-3.5 py-2"
        >
          {/* Sticky Top Role Tabs + Live Scroll Completion Track */}
          <div className="flex items-center justify-between gap-4">
            <div
              role="tablist"
              aria-label="Indian LPG agency team roles"
              className="flex items-center gap-1.5 overflow-x-auto py-0.5 scrollbar-none"
            >
              {ROLE_STORIES.map((role, idx) => {
                const RIcon = role.icon;
                const isSelected = idx === roleIdx;
                return (
                  <button
                    key={role.id}
                    type="button"
                    suppressHydrationWarning
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => selectRole(idx)}
                    className={`relative inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer shrink-0 border ${
                      isSelected
                        ? "text-white border-transparent shadow-sm"
                        : "bg-white dark:bg-[#0D1526] text-slate-700 dark:text-slate-300 border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="role-flow-selector-pill"
                        transition={{ type: "spring", stiffness: 380, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-slate-900 dark:bg-blue-600"
                      />
                    )}
                    <RIcon className="relative z-10 w-3.5 h-3.5 shrink-0" />
                    <span className="relative z-10">{role.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="hidden xl:flex items-center gap-2.5 shrink-0 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span>Scroll chapters</span>
              <div className="w-24 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 dark:bg-blue-500 transition-[width] duration-150"
                  style={{ width: `${Math.max(8, Math.round(scrollProgress * 100))}%` }}
                />
              </div>
              <span className="tabular-nums text-slate-700 dark:text-slate-200">
                {stepIdx + 1}/{totalSteps}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-12 gap-6 xl:gap-8 items-center">
            {/* Left 5 Cols: Compact Role Persona + 4 Story Steps */}
            <div className="col-span-5 space-y-2.5">
              <div className="px-3.5 py-2.5 rounded-2xl bg-white dark:bg-[#0D1526] border border-slate-200/85 dark:border-slate-800 flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/70 border border-blue-200/70 dark:border-blue-800/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <RoleIcon className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-slate-950 dark:text-white truncate">
                    {activeRole.personaName}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {activeRole.personaTag}
                  </p>
                </div>
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={activeRole.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-2"
                >
                  {activeRole.steps.map((st, idx) => {
                    const isSelected = idx === stepIdx;
                    return (
                      <button
                        key={`${activeRole.id}-${st.num}`}
                        type="button"
                        suppressHydrationWarning
                        onClick={() => scrollToStep(idx)}
                        className={`w-full text-left rounded-2xl border transition-all duration-200 cursor-pointer ${
                          isSelected
                            ? "p-3.5 bg-white dark:bg-[#0D1526] border-blue-600/85 dark:border-blue-500 shadow-[0_14px_34px_-16px_rgba(37,99,235,0.25)]"
                            : "px-3.5 py-2.5 bg-white/65 dark:bg-[#0D1526]/55 border-slate-200/80 dark:border-slate-800/80 opacity-80 hover:opacity-100"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-[11px] font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                            <span className="px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/80 border border-blue-200/70 dark:border-blue-800/70">
                              Ch {st.num}
                            </span>
                            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 font-medium">
                              <Clock className="w-3 h-3" />
                              {st.time}
                            </span>
                          </span>
                          <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 truncate">
                            {st.handoff}
                          </span>
                        </div>

                        <h4 className="text-[13px] font-bold text-slate-950 dark:text-white leading-snug mt-1">
                          {st.title}
                        </h4>

                        {isSelected && (
                          <div className="mt-2 space-y-2">
                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                              {st.realTimeStory}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-200/75 dark:border-slate-800">
                              {st.capabilities.map((cap) => (
                                <span
                                  key={cap}
                                  className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700"
                                >
                                  <CheckCircle2 className="w-2.5 h-2.5 text-blue-600 dark:text-blue-400" />
                                  {cap}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Right 7 Cols: Pinned 3D Frame (Fits Cleanly Inside 1 Viewport!) */}
            <div className="col-span-7 py-1">
              <div className="story-3d-perspective relative w-full">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-3 bg-gradient-to-tr from-blue-500/12 via-indigo-400/8 to-sky-400/12 blur-2xl rounded-3xl"
                />

                <div
                  className="story-3d-diorama relative"
                  style={{
                    transform: `rotateX(${scrollTiltDeg.rx}deg) rotateY(${scrollTiltDeg.ry}deg)`,
                  }}
                >
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 rounded-3xl bg-blue-600/10 dark:bg-blue-500/15 border border-blue-300/40 dark:border-blue-700/40"
                    style={{ transform: "translate3d(10px, 10px, -20px)" }}
                  />

                  <div className="relative rounded-3xl overflow-hidden border border-slate-200/95 dark:border-slate-700/85 bg-white dark:bg-[#0D1526] shadow-[0_26px_58px_-18px_rgba(15,23,42,0.22)] dark:shadow-[0_26px_58px_-18px_rgba(0,0,0,0.75)]">
                    {/* Frame Chrome */}
                    <div className="flex items-center justify-between gap-3 px-4 py-2 bg-[#1B2230] dark:bg-[#0F172A] border-b border-slate-700/70">
                      <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#FF5F56]" />
                        <span className="w-2.5 h-2.5 rounded-full bg-[#FFBD2E]" />
                        <span className="w-2.5 h-2.5 rounded-full bg-[#27C93F]" />
                      </div>

                      <span className="text-xs font-medium text-slate-200 truncate">
                        {activeRole.label} — Step {activeStep.num}: {activeStep.title}
                      </span>

                      <button
                        type="button"
                        suppressHydrationWarning
                        onClick={() => setAutoPlay((prev) => !prev)}
                        aria-label={autoPlay ? "Pause role story tour" : "Auto-play chapters"}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/15 text-[11px] text-slate-200 shrink-0 cursor-pointer"
                      >
                        {autoPlay ? (
                          <>
                            <Pause className="w-3 h-3" /> Pause
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3" /> Auto
                          </>
                        )}
                      </button>
                    </div>

                    {/* Constrained Height Studio Viewport (Never Clips Off Laptop Screens!) */}
                    <div className="relative w-full aspect-[16/9] max-h-[42vh] overflow-hidden bg-[#F8FAFC] flex items-center justify-center">
                      <AnimatePresence mode="wait">
                        <motion.img
                          key={`${activeRole.id}-${activeStep.num}`}
                          src={activeStep.image}
                          alt={activeStep.imageCaption}
                          initial={{ opacity: 0.35, y: 8, scale: 1.01 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0.35, y: -6 }}
                          transition={{ duration: 0.28 }}
                          className="w-full h-full object-contain bg-[#F8FAFC]"
                        />
                      </AnimatePresence>
                    </div>

                    {/* Compact Bottom Controls (Always Visible Inside Sticky Frame) */}
                    <div className="px-3.5 py-2.5 bg-slate-50/95 dark:bg-[#0B1220] border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                      <AnimatePresence mode="wait">
                        <motion.div
                          key={`${activeRole.id}-${activeStep.num}`}
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.22 }}
                          className="px-3 py-2 rounded-xl bg-white dark:bg-[#0D1526] border border-slate-200/90 dark:border-slate-800 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-950/70 border border-blue-200/70 dark:border-blue-800/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                              <RoleIcon className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {activeStep.outcomeLabel}:{" "}
                                <span className="text-blue-600 dark:text-blue-400">
                                  {activeStep.outcomeValue}
                                </span>
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {activeStep.imageCaption}
                              </p>
                            </div>
                          </div>

                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800 text-[11px] font-semibold shrink-0">
                            <CheckCircle2 className="w-3 h-3" />
                            {activeStep.handoff}
                          </span>
                        </motion.div>
                      </AnimatePresence>

                      <div className="grid grid-cols-4 gap-1.5">
                        {activeRole.steps.map((st, idx) => {
                          const activeCard = idx === stepIdx;
                          return (
                            <button
                              key={`${activeRole.id}-card-${st.num}`}
                              type="button"
                              suppressHydrationWarning
                              onClick={() => scrollToStep(idx)}
                              className={`px-2 py-1.5 rounded-lg border text-left transition cursor-pointer ${
                                activeCard
                                  ? "border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 dark:border-blue-500"
                                  : "border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/50 hover:border-slate-300"
                              }`}
                            >
                              <div className="flex items-center justify-between text-[10px] font-bold">
                                <span
                                  className={
                                    activeCard
                                      ? "text-blue-700 dark:text-blue-300"
                                      : "text-slate-500 dark:text-slate-400"
                                  }
                                >
                                  {st.num}
                                </span>
                                <span className="text-slate-400 truncate">{st.time}</span>
                              </div>
                              <p className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate">
                                {st.title}
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-400 truncate">
                          <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                          Scroll through chapters 01–04 to continue
                        </span>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mr-1">
                            {stepIdx + 1} / {totalSteps}
                          </span>
                          <button
                            type="button"
                            suppressHydrationWarning
                            onClick={() => scrollToStep(stepIdx - 1)}
                            disabled={stepIdx === 0}
                            aria-label="Previous chapter"
                            className="w-6 h-6 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            suppressHydrationWarning
                            onClick={() => scrollToStep(stepIdx + 1)}
                            disabled={stepIdx === totalSteps - 1}
                            aria-label="Next chapter"
                            className="w-6 h-6 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Mobile Interactive Touch-Swipe Role Story Component (< lg) ── */}
      <div className="lg:hidden space-y-3.5">
        {/* Scrollable Chapter Time Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
          {activeRole.steps.map((st, idx) => (
            <button
              key={`${activeRole.id}-mob-${st.num}`}
              type="button"
              suppressHydrationWarning
              onClick={() => scrollToStep(idx)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer shrink-0 border ${
                idx === stepIdx
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white dark:bg-[#0D1526] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800"
              }`}
            >
              {st.num} · {st.time}
            </button>
          ))}
        </div>

        {/* Touch-Swipeable Card */}
        <div
          className="rounded-2xl overflow-hidden border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0D1526] shadow-lg"
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const dx =
              (e.changedTouches[0]?.clientX ?? touchStartX.current) -
              touchStartX.current;
            touchStartX.current = null;
            if (Math.abs(dx) > 36) {
              scrollToStep(
                dx < 0
                  ? (stepIdx + 1) % totalSteps
                  : (stepIdx - 1 + totalSteps) % totalSteps
              );
            }
          }}
        >
          <div className="px-3 py-2 bg-[#1B2230] dark:bg-[#0F172A] flex items-center justify-between gap-2 text-xs text-slate-200">
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="w-2 h-2 rounded-full bg-[#FF5F56]" />
              <span className="w-2 h-2 rounded-full bg-[#FFBD2E]" />
              <span className="w-2 h-2 rounded-full bg-[#27C93F]" />
            </div>
            <span className="truncate font-medium">
              {activeRole.personaName}
            </span>
            <span className="text-[11px] tabular-nums text-blue-300 shrink-0">
              {stepIdx + 1}/{totalSteps}
            </span>
          </div>

          <div className="aspect-[16/9] w-full overflow-hidden bg-[#F8FAFC]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={activeStep.image}
              alt={activeStep.imageCaption}
              className="w-full h-full object-contain bg-[#F8FAFC]"
            />
          </div>

          <div className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                  {activeStep.time} · {activeStep.handoff}
                </p>
                <h4 className="text-base font-bold text-slate-950 dark:text-white mt-0.5 leading-snug">
                  {activeStep.title}
                </h4>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  suppressHydrationWarning
                  onClick={() =>
                    scrollToStep((stepIdx - 1 + totalSteps) % totalSteps)
                  }
                  aria-label="Previous chapter"
                  className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700 flex items-center justify-center"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  suppressHydrationWarning
                  onClick={() => scrollToStep((stepIdx + 1) % totalSteps)}
                  aria-label="Next chapter"
                  className="w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700 flex items-center justify-center"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeStep.realTimeStory}
            </p>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0B1220] border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-500 dark:text-slate-400">
                {activeStep.outcomeLabel}
              </span>
              <span className="font-bold text-blue-600 dark:text-blue-400">
                {activeStep.outcomeValue}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {activeStep.capabilities.map((cap) => (
                <span
                  key={cap}
                  className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                  {cap}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
