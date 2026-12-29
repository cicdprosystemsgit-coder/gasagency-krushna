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
  Sun,
  Sunset,
  Sunrise,
  Truck,
  UserCheck,
  UtensilsCrossed,
  Volume2,
  VolumeX,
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
    shortLabel: "Office",
    zoneLabel: "Agency Office",
    headline: "Manager assigns 4 Domestic + 2 Commercial route",
    promptQuestion: "Gate pass issued. Dispatch truck to Godown Depot?",
    actionLabel: "Dispatch to Godown",
    icon: Building2,
  },
  {
    id: "godown_arrive",
    shortLabel: "Arrive Bay",
    zoneLabel: "Godown Gate",
    headline: "Smart godown shutter opens for truck bay",
    promptQuestion: "Shutter open. Load 4× 14.2kg & 2× 19kg cylinders?",
    actionLabel: "Load 6 Cylinders",
    icon: Warehouse,
  },
  {
    id: "godown_load",
    shortLabel: "Load Stock",
    zoneLabel: "Godown Dock",
    headline: "Vikram stacks 6 filled cylinders onto flatbed",
    promptQuestion: "Load verified. Top up fleet fuel at CNG Pump?",
    actionLabel: "Drive to CNG",
    icon: PackagePlus,
  },
  {
    id: "fuel_stop",
    shortLabel: "CNG Pump",
    zoneLabel: "CNG Station",
    headline: "Refueled fleet & synced ₹1,200 expense voucher",
    promptQuestion: "Receipt uploaded. Proceed to Sharma Domestic Villa?",
    actionLabel: "Drive to Villa",
    icon: Fuel,
  },
  {
    id: "domestic_arrive",
    shortLabel: "Villa Stop",
    zoneLabel: "Sharma Villa",
    headline: "Arrived at Domestic Villa customer gate",
    promptQuestion: "Customer ready. Hand over 14.2kg refill & bill ₹915?",
    actionLabel: "Deliver & Bill",
    icon: Home,
  },
  {
    id: "domestic_pay",
    shortLabel: "Home Pay",
    zoneLabel: "Doorstep Pay",
    headline: "14.2kg swapped • Choose Cash or UPI QR ₹915",
    promptQuestion: "Payment verified. Continue to Skyline Apartments?",
    actionLabel: "Go to Apartments",
    icon: QrCode,
  },
  {
    id: "apartment_drop",
    shortLabel: "Apartments",
    zoneLabel: "Skyline Apts",
    headline: "Delivered 3× 14.2kg domestic bulk drop (₹2,745)",
    promptQuestion: "4/6 refills complete. Drive to Spice Route Hotel?",
    actionLabel: "Drive to Hotel",
    icon: Building2,
  },
  {
    id: "hotel_arrive",
    shortLabel: "Hotel Bay",
    zoneLabel: "Spice Route Hotel",
    headline: "Parked at Commercial Hotel kitchen manifold bay",
    promptQuestion: "Chef ready. Install 2× 19kg cylinders & open GST bill?",
    actionLabel: "Swap 19kg & Bill",
    icon: UtensilsCrossed,
  },
  {
    id: "hotel_gst",
    shortLabel: "GST / Udhari",
    zoneLabel: "B2B Closing",
    headline: "2× 19kg installed • Choose GST UPI or B2B Udhari",
    promptQuestion: "All 6 deliveries complete (₹7,340). Return to Office?",
    actionLabel: "Return to Office",
    icon: FileText,
  },
  {
    id: "office_settle",
    shortLabel: "Closing",
    zoneLabel: "Office Closing",
    headline: "Settled ₹7,340 cash, UPI, GST & ₹1,200 fuel slip",
    promptQuestion: "Zero variance verified. Return 6 empties to Godown?",
    actionLabel: "Unload Empties",
    icon: UserCheck,
  },
  {
    id: "godown_unload",
    shortLabel: "Return Bay",
    zoneLabel: "Return Bay",
    headline: "Unloaded all 6 empty cylinders onto return dock",
    promptQuestion: "Vehicle empty & shift locked cleanly. Replay shift?",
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
  shiftTime: "07:15 AM",
  shiftPhase: "Morning",
  erpEvent: "Runsheet #RS-108 Assigned",
  isTransit: false,
  activeZoneName: "Agency Office Hub",
  targetDistanceM: 0,
  zoneReached: true,
  completedStepsCount: 0,
};

function playSoftUiTone(kind: "step" | "pay") {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    const now = ctx.currentTime;
    if (kind === "pay") {
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(990, now + 0.09);
    } else {
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(620, now + 0.07);
    }
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 250);
  } catch {
    // Ignore audio context restrictions
  }
}

export function LandingHero3DStage() {
  const [stageIndex, setStageIndex] = useState(0);
  const [paymentMode, setPaymentMode] = useState<GamePaymentMode>("upi");
  const [b2bPaymentMode, setB2bPaymentMode] = useState<GameB2BPaymentMode>("gst_upi");
  const [autoPlay, setAutoPlay] = useState(true);
  const [freeDrive, setFreeDrive] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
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

  const PhaseIcon =
    telemetry.shiftPhase === "Morning"
      ? Sunrise
      : telemetry.shiftPhase === "Midday"
        ? Sun
        : Sunset;

  const advanceStage = useCallback(() => {
    setStageIndex((prev) => (prev + 1) % MISSION_STEPS.length);
    if (soundEnabled) playSoftUiTone("step");
  }, [soundEnabled]);

  const prevStage = useCallback(() => {
    setStageIndex((prev) => Math.max(0, prev - 1));
    if (soundEnabled) playSoftUiTone("step");
  }, [soundEnabled]);

  const handleZoneJump = useCallback(
    (targetStage: GameStageId) => {
      const idx = MISSION_STEPS.findIndex((s) => s.id === targetStage);
      if (idx >= 0) {
        setAutoPlay(false);
        setStageIndex(idx);
        if (soundEnabled) playSoftUiTone("step");
      }
    },
    [soundEnabled]
  );

  const triggerManualTaskAction = useCallback(() => {
    setManualActionCounter((c) => c + 1);
    if (soundEnabled) playSoftUiTone("pay");
  }, [soundEnabled]);

  const handleSelectStage = (idx: number) => {
    setStageIndex(idx);
    setAutoPlay(false);
    if (soundEnabled) playSoftUiTone("step");
  };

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
      <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] shadow-[0_24px_56px_-18px_rgba(15,23,42,0.18)] dark:shadow-[0_24px_56px_-18px_rgba(0,0,0,0.72)]">
        {/* Interactive Modern 3D Canvas Viewport */}
        <div className="relative h-[380px] sm:h-[440px] lg:h-[490px] w-full bg-[#EFF5FF] dark:bg-[#0B1326] overflow-hidden">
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
            onZoneJump={handleZoneJump}
            onTelemetryChange={setTelemetry}
          />

          {/* Top Floating Glass Telemetry & Control Strip */}
          <div className="pointer-events-none absolute top-3 inset-x-3 flex items-center justify-between gap-2 z-10">
            {/* Left: Shift Clock + Zone Status Pill */}
            <div className="pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-950/80 text-white border border-white/15 backdrop-blur-md shadow-sm text-[11px] min-w-0 max-w-[65%]">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  freeDrive
                    ? "bg-cyan-400 animate-pulse"
                    : telemetry.isTransit
                      ? "bg-amber-400 animate-pulse"
                      : "bg-emerald-400"
                }`}
              />
              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-200 shrink-0">
                <PhaseIcon
                  className={`w-3.5 h-3.5 ${
                    telemetry.shiftPhase === "Morning"
                      ? "text-amber-300"
                      : telemetry.shiftPhase === "Midday"
                        ? "text-sky-300"
                        : "text-orange-400"
                  }`}
                />
                {telemetry.shiftTime}
              </span>
              <span className="text-white/25">|</span>
              <span className="font-medium truncate text-slate-100">
                {freeDrive
                  ? all11Complete
                    ? "Shift Complete (11/11)"
                    : `Drive • ${activeMission.zoneLabel}`
                  : `${stageIndex + 1}/11 • ${activeMission.zoneLabel}`}
              </span>
            </div>

            {/* Right: Minimal Spatial Controls */}
            <div className="pointer-events-auto flex items-center gap-1 p-1 rounded-full bg-slate-950/80 border border-white/15 backdrop-blur-md shadow-sm shrink-0">
              <button
                type="button"
                suppressHydrationWarning
                onClick={() => {
                  setFreeDrive((prev) => !prev);
                  setAutoPlay(false);
                  setCameraMode("follow");
                }}
                aria-label="Toggle Hand-Control Drive WASD/Arrow mode"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                  freeDrive
                    ? "bg-cyan-500 text-slate-950"
                    : "text-slate-200 hover:bg-white/10"
                }`}
                title="Drive truck manually with WASD or Arrow keys"
              >
                <Truck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{freeDrive ? "Exit Drive" : "Drive"}</span>
              </button>

              <button
                type="button"
                suppressHydrationWarning
                onClick={() =>
                  setCameraMode((prev) => (prev === "follow" ? "overview" : "follow"))
                }
                aria-label="Toggle 3D camera mode"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium text-slate-200 hover:bg-white/10 transition cursor-pointer"
                title={cameraMode === "follow" ? "Switch to Town Map view" : "Switch to Follow Camera"}
              >
                {cameraMode === "follow" ? (
                  <Focus className="w-3.5 h-3.5 text-sky-300" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-slate-300" />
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
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer ${
                  autoPlay
                    ? "bg-emerald-500/25 text-emerald-200"
                    : "text-slate-200 hover:bg-white/10"
                }`}
                title={autoPlay ? "Pause guided shift" : "Resume guided shift"}
              >
                {autoPlay ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span className="hidden md:inline">Auto</span>
              </button>

              <button
                type="button"
                suppressHydrationWarning
                onClick={() => setSoundEnabled((s) => !s)}
                aria-label={soundEnabled ? "Mute UI sound effects" : "Enable UI sound effects"}
                className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                title={soundEnabled ? "Mute chimes" : "Enable subtle UI chimes"}
              >
                {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-sky-300" /> : <VolumeX className="w-3.5 h-3.5" />}
              </button>

              <button
                type="button"
                suppressHydrationWarning
                onClick={() => {
                  setResetCounter((c) => c + 1);
                  setCameraMode("follow");
                }}
                aria-label="Recenter 3D camera"
                className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                title="Recenter camera"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Bottom Floating Frosted Mission HUD */}
          <div className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center z-10">
            {freeDrive ? (
              <div className="pointer-events-auto w-full max-w-[680px] rounded-xl bg-slate-950/88 backdrop-blur-md border border-white/15 shadow-xl px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-white">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      all11Complete
                        ? "bg-emerald-600 text-white"
                        : telemetry.zoneReached
                          ? "bg-cyan-500 text-slate-950"
                          : "bg-blue-600 text-white"
                    }`}
                  >
                    <MissionIcon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-white truncate">
                        {activeMission.headline}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px] text-cyan-300 shrink-0">
                        {all11Complete ? "Done" : telemetry.zoneReached ? "In Zone" : `${telemetry.targetDistanceM}m`}
                      </span>
                    </div>
                    <p className="text-[10.5px] text-slate-300 truncate mt-0.5">
                      {telemetry.zoneReached
                        ? activeMission.promptQuestion
                        : `Steer with WASD / Arrows to ${activeMission.zoneLabel} or tap Go`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 flex-wrap">
                  {activeMission.id === "domestic_pay" && (
                    <div className="flex items-center gap-0.5 bg-slate-800 p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMode("upi");
                          if (soundEnabled) playSoftUiTone("pay");
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold transition cursor-pointer ${
                          paymentMode === "upi" ? "bg-blue-600 text-white" : "text-slate-300"
                        }`}
                      >
                        <QrCode className="w-3 h-3" />
                        UPI
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMode("cash");
                          if (soundEnabled) playSoftUiTone("pay");
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold transition cursor-pointer ${
                          paymentMode === "cash" ? "bg-emerald-600 text-white" : "text-slate-300"
                        }`}
                      >
                        <Banknote className="w-3 h-3" />
                        Cash
                      </button>
                    </div>
                  )}

                  {activeMission.id === "hotel_gst" && (
                    <div className="flex items-center gap-0.5 bg-slate-800 p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          setB2bPaymentMode("gst_upi");
                          if (soundEnabled) playSoftUiTone("pay");
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold transition cursor-pointer ${
                          b2bPaymentMode === "gst_upi" ? "bg-blue-600 text-white" : "text-slate-300"
                        }`}
                      >
                        <QrCode className="w-3 h-3" />
                        GST UPI
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setB2bPaymentMode("udhari");
                          if (soundEnabled) playSoftUiTone("pay");
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold transition cursor-pointer ${
                          b2bPaymentMode === "udhari" ? "bg-amber-600 text-white" : "text-slate-300"
                        }`}
                      >
                        <FileText className="w-3 h-3" />
                        Udhari
                      </button>
                    </div>
                  )}

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Steer left"
                      onMouseDown={() => setTouchKey("left", true)}
                      onMouseUp={() => setTouchKey("left", false)}
                      onMouseLeave={() => setTouchKey("left", false)}
                      onTouchStart={() => setTouchKey("left", true)}
                      onTouchEnd={() => setTouchKey("left", false)}
                      className="w-7 h-7 rounded bg-white/15 hover:bg-cyan-500/35 active:bg-cyan-500 flex items-center justify-center cursor-pointer transition touch-none"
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
                      className="w-7 h-7 rounded bg-blue-600 hover:bg-blue-500 active:bg-blue-400 flex items-center justify-center cursor-pointer transition touch-none"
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
                      className="w-7 h-7 rounded bg-white/15 hover:bg-amber-500/35 active:bg-amber-500 flex items-center justify-center cursor-pointer transition touch-none"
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
                      className="w-7 h-7 rounded bg-white/15 hover:bg-cyan-500/35 active:bg-cyan-500 flex items-center justify-center cursor-pointer transition touch-none"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={triggerManualTaskAction}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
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
              <div className="pointer-events-auto w-full max-w-[660px] rounded-xl bg-white/92 dark:bg-slate-950/88 backdrop-blur-md border border-slate-200/90 dark:border-white/15 shadow-lg px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                    <MissionIcon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-slate-950 dark:text-white leading-tight truncate">
                      {activeMission.headline}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug truncate">
                      {telemetry.isTransit
                        ? "Truck en route — click any 3D building to jump directly"
                        : activeMission.promptQuestion}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-1.5 shrink-0 flex-wrap">
                  {activeMission.id === "domestic_pay" && !telemetry.isTransit && (
                    <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMode("upi");
                          if (soundEnabled) playSoftUiTone("pay");
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                          paymentMode === "upi"
                            ? "bg-blue-600 text-white"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        <QrCode className="w-3 h-3" />
                        UPI
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMode("cash");
                          if (soundEnabled) playSoftUiTone("pay");
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                          paymentMode === "cash"
                            ? "bg-emerald-600 text-white"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        <Banknote className="w-3 h-3" />
                        Cash
                      </button>
                    </div>
                  )}

                  {activeMission.id === "hotel_gst" && !telemetry.isTransit && (
                    <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          setB2bPaymentMode("gst_upi");
                          if (soundEnabled) playSoftUiTone("pay");
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                          b2bPaymentMode === "gst_upi"
                            ? "bg-blue-600 text-white"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        <QrCode className="w-3 h-3" />
                        GST UPI
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setB2bPaymentMode("udhari");
                          if (soundEnabled) playSoftUiTone("pay");
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                          b2bPaymentMode === "udhari"
                            ? "bg-amber-600 text-white"
                            : "text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        <FileText className="w-3 h-3" />
                        Udhari
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    suppressHydrationWarning
                    disabled={stageIndex === 0}
                    onClick={() => {
                      setAutoPlay(false);
                      prevStage();
                    }}
                    aria-label="Previous step (Left Arrow)"
                    className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-xs font-semibold transition ${
                      stageIndex === 0
                        ? "bg-slate-100 dark:bg-slate-800/40 text-slate-400 cursor-not-allowed"
                        : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                    }`}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    suppressHydrationWarning
                    onClick={() => {
                      setAutoPlay(false);
                      advanceStage();
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold transition cursor-pointer whitespace-nowrap"
                  >
                    <span>{activeMission.actionLabel}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 11-Node Connected Route Timeline */}
        <div className="px-3.5 py-2.5 bg-slate-50/90 dark:bg-[#0B1220] border-t border-slate-200 dark:border-slate-800 flex items-center gap-1 overflow-x-auto scrollbar-none">
          {MISSION_STEPS.map((step, idx) => {
            const isPast = idx < stageIndex || (all11Complete && idx === stageIndex);
            const isCurrent = !isPast && idx === stageIndex;
            return (
              <button
                key={step.id}
                type="button"
                suppressHydrationWarning
                onClick={() => handleSelectStage(idx)}
                className={`relative px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition cursor-pointer shrink-0 inline-flex items-center gap-1 ${
                  isCurrent
                    ? "text-white"
                    : isPast
                      ? "text-emerald-700 dark:text-emerald-300 bg-emerald-50/80 dark:bg-emerald-950/35"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800/60"
                }`}
              >
                {isCurrent && (
                  <motion.span
                    layoutId="hero-game-step-pill"
                    transition={{ type: "spring", stiffness: 400, damping: 32 }}
                    className="absolute inset-0 rounded-md bg-blue-600"
                  />
                )}
                {isPast && (
                  <Check className="relative z-10 w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
                <span className="relative z-10 font-mono tabular-nums text-[10px] opacity-75">
                  {idx + 1}.
                </span>
                <span className="relative z-10">{step.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Live ERP Ledger Sync Telemetry Strip */}
        <div className="px-4 py-3 bg-white dark:bg-[#0D1526] border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
              Truck Cargo Bed
            </p>
            <p className="text-xs font-semibold font-mono tabular-nums text-slate-900 dark:text-white truncate mt-0.5">
              {telemetry.filledDomestic} Dom • {telemetry.filledCommercial} Comm • {telemetry.emptyInTruck} Empty
            </p>
          </div>

          <div className="min-w-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-800 sm:pl-3">
            <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
              Collection &amp; Drops
            </p>
            <p className="text-xs font-semibold font-mono tabular-nums text-slate-900 dark:text-white truncate mt-0.5">
              ₹{telemetry.collectedRupees.toLocaleString("en-IN")} ({telemetry.deliveredCount}/6 Drops)
            </p>
          </div>

          <div className="min-w-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-800 sm:pl-3">
            <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
              Live ERP Sync
            </p>
            <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 truncate mt-0.5">
              {telemetry.erpEvent}
            </p>
          </div>

          <div className="min-w-0 sm:border-l sm:border-slate-200 dark:sm:border-slate-800 sm:pl-3">
            <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
              Closing Ledger
            </p>
            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 truncate mt-0.5">
              {telemetry.ledgerStatus}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
