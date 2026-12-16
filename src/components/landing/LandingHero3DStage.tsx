"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Banknote,
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  Focus,
  Fuel,
  Home,
  PackagePlus,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  Truck,
  UserCheck,
  UtensilsCrossed,
  Warehouse,
} from "lucide-react";
import {
  type DriveKeyState,
  type GameB2BPaymentMode,
  type GameCameraMode,
  type GamePaymentMode,
  type GameStageId,
  type GameTelemetry,
  LandingHero3DGame,
} from "./LandingHero3DGame";

interface MissionStepSpec {
  id: GameStageId;
  shortLabel: string;
  zoneLabel: string;
  headline: string;
  promptQuestion: string;
  actionLabel: string;
  icon: typeof Truck;
}

const MISSION_STEPS: MissionStepSpec[] = [
  {
    id: "office_briefing",
    shortLabel: "1. Office",
    zoneLabel: "Agency Office",
    headline: "Manager assigns 4 Domestic + 2 Commercial route",
    promptQuestion: "Gate pass ready. Drive LPG Delivery Truck to Godown Depot?",
    actionLabel: "Drive to Godown",
    icon: Building2,
  },
  {
    id: "godown_arrive",
    shortLabel: "2. Go Godown",
    zoneLabel: "Godown Gate",
    headline: "Passed Plant Tanker • Smart shutter opens at bay",
    promptQuestion: "Shutter open! Pick 4 blue (14.2kg) & 2 tall (19kg) cylinders?",
    actionLabel: "Load 6 Cylinders",
    icon: Warehouse,
  },
  {
    id: "godown_load",
    shortLabel: "3. Load Stock",
    zoneLabel: "Godown Dock",
    headline: "Vikram stacks all 6 filled cylinders onto flatbed",
    promptQuestion: "Load verified (4 Dom + 2 Comm). Top up Diesel at CNG Pump?",
    actionLabel: "Go to Fuel Pump",
    icon: PackagePlus,
  },
  {
    id: "fuel_stop",
    shortLabel: "4. Fuel Pump",
    zoneLabel: "CNG Station",
    headline: "Refueled under canopy & logged ₹1,200 Expense receipt",
    promptQuestion: "Receipt uploaded to Manager! Drive to Sharma Domestic Villa?",
    actionLabel: "Drive to Villa",
    icon: Fuel,
  },
  {
    id: "domestic_arrive",
    shortLabel: "5. Villa",
    zoneLabel: "Sharma Villa",
    headline: "LPG Delivery Truck parks cleanly beside Domestic Villa porch",
    promptQuestion: "Customer waiting! Hand over 14.2kg cylinder & collect ₹915?",
    actionLabel: "Deliver & Open Pay",
    icon: Home,
  },
  {
    id: "domestic_pay",
    shortLabel: "6. Home Pay",
    zoneLabel: "Doorstep Pay",
    headline: "14.2kg swapped • Choose Cash or UPI QR ₹915 (5★)",
    promptQuestion: "Payment verified! Head to Skyline Apartments for 3-flat drop?",
    actionLabel: "Go to Apartments",
    icon: QrCode,
  },
  {
    id: "apartment_drop",
    shortLabel: "7. Apartments",
    zoneLabel: "Skyline Apts",
    headline: "Delivered 3× 14.2kg domestic bulk drop (₹2,745)",
    promptQuestion: "4/6 cylinders delivered! Proceed to Spice Route Hotel B2B?",
    actionLabel: "Drive to Hotel B2B",
    icon: Building2,
  },
  {
    id: "hotel_arrive",
    shortLabel: "8. Hotel B2B",
    zoneLabel: "Spice Route Hotel",
    headline: "Arrived at Commercial Hotel kitchen manifold bay",
    promptQuestion: "Hotel Chef waiting! Install 2× 19kg commercial cylinders & bill GST?",
    actionLabel: "Swap 19kg & Bill",
    icon: UtensilsCrossed,
  },
  {
    id: "hotel_gst",
    shortLabel: "9. GST Bill",
    zoneLabel: "B2B Closing",
    headline: "2× 19kg installed • Choose GST UPI or Credit Udhari (5★)",
    promptQuestion: "All 6 deliveries complete (₹7,340 total)! Return to Agency Office?",
    actionLabel: "Return to Office",
    icon: FileText,
  },
  {
    id: "office_settle",
    shortLabel: "10. Manager",
    zoneLabel: "Office Closing",
    headline: "Submit ₹7,340 cash, UPI, GST & ₹1,200 fuel slip",
    promptQuestion: "0 Variance settled with Manager! Go unload 6 empties at Godown?",
    actionLabel: "Unload Empties",
    icon: UserCheck,
  },
  {
    id: "godown_unload",
    shortLabel: "11. Empty",
    zoneLabel: "Return Bay",
    headline: "Vikram unloads all 6 grey empty cylinders onto dock",
    promptQuestion: "Vehicle empty & shift locked cleanly! Replay the full shift?",
    actionLabel: "Replay Shift",
    icon: CheckCircle2,
  },
];

const INITIAL_TELEMETRY: GameTelemetry = {
  filledDomestic: 0,
  filledCommercial: 0,
  emptyInTruck: 0,
  deliveredCount: 0,
  collectedRupees: 0,
  satisfactionLabel: "Gate Pass Ready",
  ledgerStatus: "Manifest: 4 Dom + 2 Comm",
  isTransit: false,
  activeZoneName: "Agency Office Hub",
  targetDistanceM: 0,
  zoneReached: true,
  completedStepsCount: 0,
};

export function LandingHero3DStage() {
  const [stageIndex, setStageIndex] = useState(0);
  const [paymentMode, setPaymentMode] = useState<GamePaymentMode>("upi");
  const [b2bPaymentMode, setB2bPaymentMode] = useState<GameB2BPaymentMode>("gst_upi");
  const [autoPlay, setAutoPlay] = useState(true);
  const [freeDrive, setFreeDrive] = useState(false);
  const [cameraMode, setCameraMode] = useState<GameCameraMode>("follow");
  const [resetCounter, setResetCounter] = useState(0);
  const [manualActionCounter, setManualActionCounter] = useState(0);
  const [telemetry, setTelemetry] = useState<GameTelemetry>(INITIAL_TELEMETRY);

  const driveKeysRef = useRef<DriveKeyState>({
    up: false,
    down: false,
    left: false,
    right: false,
  });

  const activeMission = MISSION_STEPS[stageIndex] ?? MISSION_STEPS[0];
  const MissionIcon = activeMission.icon;
  const all11Complete = telemetry.completedStepsCount >= MISSION_STEPS.length;

  const advanceStage = useCallback(() => {
    setStageIndex((prev) => (prev + 1) % MISSION_STEPS.length);
  }, []);

  const prevStage = useCallback(() => {
    setStageIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const triggerManualTaskAction = useCallback(() => {
    setManualActionCounter((c) => c + 1);
  }, []);

  const handleSelectStage = (idx: number) => {
    setStageIndex(idx);
    setAutoPlay(false);
  };

  // Global keyboard arrow, WASD & Space support for mission stepping or hand-control driving
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;

      if (freeDrive) {
        if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
          e.preventDefault();
          driveKeysRef.current.up = true;
        } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
          e.preventDefault();
          driveKeysRef.current.down = true;
        } else if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
          e.preventDefault();
          driveKeysRef.current.left = true;
        } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
          e.preventDefault();
          driveKeysRef.current.right = true;
        } else if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          triggerManualTaskAction();
        }
        return;
      }

      if (e.key === "ArrowRight") {
        e.preventDefault();
        setAutoPlay(false);
        advanceStage();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setAutoPlay(false);
        prevStage();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") driveKeysRef.current.up = false;
      if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") driveKeysRef.current.down = false;
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") driveKeysRef.current.left = false;
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") driveKeysRef.current.right = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [advanceStage, prevStage, freeDrive, triggerManualTaskAction]);

  const setTouchKey = (key: keyof DriveKeyState, pressed: boolean) => {
    driveKeysRef.current[key] = pressed;
  };

  return (
    <div className="relative w-full">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-3 bg-gradient-to-tr from-blue-500/14 via-indigo-500/8 to-emerald-400/12 blur-2xl rounded-3xl"
      />

      <div className="relative rounded-3xl overflow-hidden border border-slate-200/95 dark:border-slate-700/85 bg-white dark:bg-[#0D1526] shadow-[0_28px_64px_-20px_rgba(15,23,42,0.22)] dark:shadow-[0_28px_64px_-20px_rgba(0,0,0,0.75)]">
        {/* Top Game Viewport Bar */}
        <div className="px-3.5 sm:px-4 py-2.5 bg-[#1B2230] dark:bg-[#0F172A] border-b border-slate-700/70 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                freeDrive
                  ? "bg-cyan-400 animate-pulse"
                  : telemetry.isTransit
                    ? "bg-amber-400 animate-pulse"
                    : "bg-emerald-400"
              }`}
            />
            <span className="text-xs font-semibold text-slate-100 truncate">
              {freeDrive
                ? all11Complete
                  ? "Drive Mode • 11/11 Tasks Completed!"
                  : `Drive Mode • Step ${stageIndex + 1}/11 • ${activeMission.zoneLabel}`
                : `Step ${stageIndex + 1}/11 • ${activeMission.zoneLabel}`}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              suppressHydrationWarning
              onClick={() => {
                setFreeDrive((prev) => !prev);
                setAutoPlay(false);
                setCameraMode("follow");
              }}
              aria-label="Toggle Hand-Control Drive WASD/Arrow mode"
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                freeDrive
                  ? "bg-cyan-500/25 text-cyan-200 border border-cyan-400/50"
                  : "bg-white/10 hover:bg-white/15 text-slate-200"
              }`}
              title="Drive the LPG Delivery Truck yourself & complete all 11 tasks"
            >
              <Truck className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{freeDrive ? "Exit Drive" : "Drive Truck"}</span>
            </button>

            <button
              type="button"
              suppressHydrationWarning
              onClick={() =>
                setCameraMode((prev) => (prev === "follow" ? "overview" : "follow"))
              }
              aria-label="Toggle 3D camera mode"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-medium text-slate-200 transition cursor-pointer"
              title={
                cameraMode === "follow"
                  ? "Follow Cam — switch to full Town Map"
                  : "Town View — switch to Follow Cam"
              }
            >
              {cameraMode === "follow" ? (
                <Focus className="w-3 h-3 text-sky-300" />
              ) : (
                <Eye className="w-3 h-3 text-slate-300" />
              )}
              <span className="hidden md:inline">
                {cameraMode === "follow" ? "Follow" : "Map"}
              </span>
            </button>

            <button
              type="button"
              suppressHydrationWarning
              onClick={() => {
                setFreeDrive(false);
                setAutoPlay((prev) => !prev);
              }}
              aria-label={autoPlay ? "Pause auto tour" : "Start auto tour"}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                autoPlay
                  ? "bg-emerald-500/25 text-emerald-200 border border-emerald-400/40"
                  : "bg-white/10 hover:bg-white/15 text-slate-200"
              }`}
            >
              {autoPlay ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span className="hidden md:inline">Auto</span>
            </button>

            <button
              type="button"
              suppressHydrationWarning
              onClick={() => {
                setResetCounter((c) => c + 1);
                setCameraMode("follow");
              }}
              aria-label="Recenter 3D camera"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-medium text-slate-200 transition cursor-pointer"
              title="Recenter camera"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Real-Time Three.js 6-Zone Futuristic PBR Town */}
        <div className="relative h-[340px] sm:h-[410px] lg:h-[445px] w-full bg-[#EFF5FF] dark:bg-[#0B1326] overflow-hidden">
          <LandingHero3DGame
            stage={activeMission.id}
            paymentMode={paymentMode}
            b2bPaymentMode={b2bPaymentMode}
            autoPlay={autoPlay}
            freeDrive={freeDrive}
            cameraMode={cameraMode}
            resetCounter={resetCounter}
            manualActionCounter={manualActionCounter}
            driveKeysRef={driveKeysRef}
            onStageAdvance={advanceStage}
            onTelemetryChange={setTelemetry}
          />

          {/* Top-Left Live Status Pill + Keyboard Hint */}
          <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/92 dark:bg-[#0F172A]/92 backdrop-blur-sm border border-slate-200/90 dark:border-slate-700/80 shadow-xs text-[11px] font-semibold text-slate-800 dark:text-slate-100">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  all11Complete
                    ? "bg-emerald-500"
                    : telemetry.isTransit
                      ? "bg-amber-500 animate-ping"
                      : "bg-emerald-500"
                }`}
              />
              <span>{telemetry.ledgerStatus}</span>
            </div>

            <div className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900/75 text-[10px] font-medium text-slate-200 backdrop-blur-sm">
              {freeDrive
                ? "↑↓←→ / WASD Drive • Space Complete Task"
                : "Keys: ← / → Step • Drag 360°"}
            </div>
          </div>

          {/* Bottom Interactive HUD (Unified Mission Tasks + Hand-Control Steer Pad) */}
          <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 flex justify-center">
            {freeDrive ? (
              <div className="pointer-events-auto w-full max-w-[680px] rounded-2xl bg-slate-900/92 backdrop-blur-md border border-slate-700/80 shadow-xl px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-white">
                <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                  <span
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${
                      all11Complete
                        ? "bg-emerald-600 text-white"
                        : telemetry.zoneReached
                          ? "bg-cyan-600 text-white"
                          : "bg-blue-600 text-white"
                    }`}
                  >
                    <MissionIcon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] font-bold text-white leading-tight truncate">
                        {activeMission.headline}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider shrink-0 ${
                          all11Complete || telemetry.zoneReached
                            ? "bg-emerald-500/25 text-emerald-300 border border-emerald-400/40"
                            : "bg-cyan-500/20 text-cyan-300 border border-cyan-400/35"
                        }`}
                      >
                        {all11Complete
                          ? "11/11 Complete"
                          : telemetry.zoneReached
                            ? "In Zone ✓"
                            : `${telemetry.targetDistanceM}m`}
                      </span>
                    </div>
                    <p className="text-[10.5px] text-slate-300 mt-0.5 leading-snug">
                      {telemetry.zoneReached
                        ? activeMission.promptQuestion
                        : `Steer along road toward ${activeMission.zoneLabel} (${telemetry.targetDistanceM}m) or tap Complete`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 flex-wrap">
                  {activeMission.id === "domestic_pay" && (
                    <div className="flex items-center gap-1 bg-slate-800 p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setPaymentMode("upi")}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                          paymentMode === "upi" ? "bg-blue-600 text-white" : "text-slate-300"
                        }`}
                      >
                        <QrCode className="w-3 h-3" />
                        UPI
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMode("cash")}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                          paymentMode === "cash" ? "bg-emerald-600 text-white" : "text-slate-300"
                        }`}
                      >
                        <Banknote className="w-3 h-3" />
                        Cash
                      </button>
                    </div>
                  )}

                  {activeMission.id === "hotel_gst" && (
                    <div className="flex items-center gap-1 bg-slate-800 p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setB2bPaymentMode("gst_upi")}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                          b2bPaymentMode === "gst_upi" ? "bg-blue-600 text-white" : "text-slate-300"
                        }`}
                      >
                        <QrCode className="w-3 h-3" />
                        GST UPI
                      </button>
                      <button
                        type="button"
                        onClick={() => setB2bPaymentMode("udhari")}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                          b2bPaymentMode === "udhari" ? "bg-amber-600 text-white" : "text-slate-300"
                        }`}
                      >
                        <FileText className="w-3 h-3" />
                        Udhari
                      </button>
                    </div>
                  )}

                  {/* Compact Left / Up / Down / Right Drive Pad */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Steer left"
                      onMouseDown={() => setTouchKey("left", true)}
                      onMouseUp={() => setTouchKey("left", false)}
                      onMouseLeave={() => setTouchKey("left", false)}
                      onTouchStart={() => setTouchKey("left", true)}
                      onTouchEnd={() => setTouchKey("left", false)}
                      className="w-8 h-8 rounded-lg bg-white/15 hover:bg-cyan-500/35 active:bg-cyan-500 flex items-center justify-center cursor-pointer transition touch-none"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Accelerate forward"
                      onMouseDown={() => setTouchKey("up", true)}
                      onMouseUp={() => setTouchKey("up", false)}
                      onMouseLeave={() => setTouchKey("up", false)}
                      onTouchStart={() => setTouchKey("up", true)}
                      onTouchEnd={() => setTouchKey("up", false)}
                      className="w-8 h-8 rounded-lg bg-blue-600 hover:bg-blue-500 active:bg-blue-400 flex items-center justify-center cursor-pointer transition touch-none"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Reverse brake"
                      onMouseDown={() => setTouchKey("down", true)}
                      onMouseUp={() => setTouchKey("down", false)}
                      onMouseLeave={() => setTouchKey("down", false)}
                      onTouchStart={() => setTouchKey("down", true)}
                      onTouchEnd={() => setTouchKey("down", false)}
                      className="w-8 h-8 rounded-lg bg-white/15 hover:bg-amber-500/35 active:bg-amber-500 flex items-center justify-center cursor-pointer transition touch-none"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Steer right"
                      onMouseDown={() => setTouchKey("right", true)}
                      onMouseUp={() => setTouchKey("right", false)}
                      onMouseLeave={() => setTouchKey("right", false)}
                      onTouchStart={() => setTouchKey("right", true)}
                      onTouchEnd={() => setTouchKey("right", false)}
                      className="w-8 h-8 rounded-lg bg-white/15 hover:bg-cyan-500/35 active:bg-cyan-500 flex items-center justify-center cursor-pointer transition touch-none"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={triggerManualTaskAction}
                    title="Complete step task (Space / Enter)"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                  >
                    <span>
                      {all11Complete
                        ? "Replay Shift"
                        : telemetry.zoneReached
                          ? activeMission.actionLabel
                          : "Go & Complete"}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="pointer-events-auto w-full max-w-[660px] rounded-2xl bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md border border-slate-200/95 dark:border-slate-700/85 shadow-xl px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <MissionIcon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-slate-900 dark:text-white leading-tight">
                      {activeMission.headline}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                      {telemetry.isTransit
                        ? "Vikram is driving the LPG Delivery Truck along the smart town avenue..."
                        : activeMission.promptQuestion}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-1.5 shrink-0 flex-wrap">
                  {activeMission.id === "domestic_pay" && !telemetry.isTransit && (
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setPaymentMode("upi")}
                        className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                          paymentMode === "upi"
                            ? "bg-blue-600 text-white shadow-2xs"
                            : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
                        }`}
                      >
                        <QrCode className="w-3 h-3" />
                        UPI
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMode("cash")}
                        className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                          paymentMode === "cash"
                            ? "bg-emerald-600 text-white shadow-2xs"
                            : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
                        }`}
                      >
                        <Banknote className="w-3 h-3" />
                        Cash
                      </button>
                    </div>
                  )}

                  {activeMission.id === "hotel_gst" && !telemetry.isTransit && (
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setB2bPaymentMode("gst_upi")}
                        className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                          b2bPaymentMode === "gst_upi"
                            ? "bg-blue-600 text-white shadow-2xs"
                            : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
                        }`}
                      >
                        <QrCode className="w-3 h-3" />
                        GST UPI
                      </button>
                      <button
                        type="button"
                        onClick={() => setB2bPaymentMode("udhari")}
                        className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                          b2bPaymentMode === "udhari"
                            ? "bg-amber-600 text-white shadow-2xs"
                            : "text-slate-600 dark:text-slate-300 hover:text-slate-900"
                        }`}
                      >
                        <FileText className="w-3 h-3" />
                        Udhari
                      </button>
                    </div>
                  )}

                  {/* Left / Right Step Buttons (Keyboard Arrow Sync) */}
                  <button
                    type="button"
                    suppressHydrationWarning
                    disabled={stageIndex === 0}
                    onClick={() => {
                      setAutoPlay(false);
                      prevStage();
                    }}
                    aria-label="Previous step (Left Arrow)"
                    title="Previous step (← Left Arrow)"
                    className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-[11px] font-semibold transition ${
                      stageIndex === 0
                        ? "bg-slate-100/70 dark:bg-slate-800/40 text-slate-400 cursor-not-allowed"
                        : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                    }`}
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Prev</span>
                  </button>

                  <button
                    type="button"
                    suppressHydrationWarning
                    onClick={() => {
                      setAutoPlay(false);
                      advanceStage();
                    }}
                    title="Next step (→ Right Arrow)"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white text-[11px] font-semibold shadow-sm shadow-blue-600/25 transition cursor-pointer whitespace-nowrap"
                  >
                    <span>{activeMission.actionLabel}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 11-Step Interactive Route Selector (Synced in both Guided & Drive Modes) */}
        <div className="px-3 py-2 bg-slate-50/95 dark:bg-[#0B1220] border-t border-slate-200/80 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          {MISSION_STEPS.map((step, idx) => {
            const isPast = idx < stageIndex || (all11Complete && idx === stageIndex);
            const isCurrent = !isPast && idx === stageIndex;
            return (
              <button
                key={step.id}
                type="button"
                suppressHydrationWarning
                onClick={() => handleSelectStage(idx)}
                className={`relative px-2.5 py-1.5 rounded-xl text-[11px] font-semibold whitespace-nowrap transition cursor-pointer shrink-0 inline-flex items-center gap-1 ${
                  isCurrent
                    ? "text-white"
                    : isPast
                      ? "text-emerald-700 dark:text-emerald-300 bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60"
                      : "text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 hover:border-slate-300"
                }`}
              >
                {isCurrent && (
                  <motion.span
                    layoutId="hero-game-step-pill"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-blue-600 shadow-xs"
                  />
                )}
                {isPast && <Check className="relative z-10 w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                <span className="relative z-10">{step.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Live Game Telemetry Footer */}
        <div className="px-4 py-2.5 bg-white dark:bg-[#0D1526] border-t border-slate-200/80 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="min-w-0">
            <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-none">
              Truck Cargo Bed
            </p>
            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate mt-1">
              {telemetry.filledDomestic} Dom • {telemetry.filledCommercial} Comm • {telemetry.emptyInTruck} Empty
            </p>
          </div>

          <div className="min-w-0 sm:border-l sm:border-slate-200/75 dark:sm:border-slate-800 sm:pl-3">
            <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-none">
              Daily Collection
            </p>
            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate mt-1">
              ₹{telemetry.collectedRupees.toLocaleString("en-IN")} ({telemetry.deliveredCount}/6 Drops)
            </p>
          </div>

          <div className="min-w-0 sm:border-l sm:border-slate-200/75 dark:sm:border-slate-800 sm:pl-3">
            <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-none">
              Customer / Fuel
            </p>
            <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 truncate mt-1">
              {telemetry.satisfactionLabel}
            </p>
          </div>

          <div className="min-w-0 sm:border-l sm:border-slate-200/75 dark:sm:border-slate-800 sm:pl-3">
            <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-none">
              Office Closing
            </p>
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 truncate mt-1">
              {telemetry.ledgerStatus}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
