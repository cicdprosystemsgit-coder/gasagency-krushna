"use client";

import { useEffect, useId, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownRight, ArrowUpRight, RefreshCw } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";
import type { DashboardAgencyMeta } from "@/lib/server/dashboard-agency";

export type ErpTimeWindow = "today" | "7d" | "30d";

const emptySubscribe = () => () => {};

export function useMounted(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

export function useDashboardLiveSync(defaultOn = true) {
  const router = useRouter();
  const [autoSync, setAutoSync] = useState(defaultOn);
  const [isRefreshing, startRefresh] = useTransition();

  useEffect(() => {
    if (!autoSync) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        startRefresh(() => {
          router.refresh();
        });
      }
    }, 30_000);
    return () => window.clearInterval(id);
  }, [autoSync, router]);

  const refreshNow = () => {
    startRefresh(() => {
      router.refresh();
    });
  };

  return { autoSync, setAutoSync, isRefreshing, refreshNow };
}

export function formatCompactINR(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 10000000) return `₹${(val / 10000000).toFixed(2)}Cr`;
  if (abs >= 100000) return `₹${(val / 100000).toFixed(2)}L`;
  if (abs >= 1000) return `₹${(val / 1000).toFixed(1)}K`;
  return `₹${Math.round(val)}`;
}

const STATUS_STYLE_MAP: Record<string, { label: string; dot: string; bg: string; text: string }> = {
  PENDING: {
    label: "Pending",
    dot: "bg-amber-500",
    bg: "bg-amber-50 dark:bg-amber-500/15",
    text: "text-amber-700 dark:text-amber-300",
  },
  MANAGER_APPROVED: {
    label: "Mgr Approved",
    dot: "bg-blue-500",
    bg: "bg-blue-50 dark:bg-blue-500/15",
    text: "text-blue-700 dark:text-blue-300",
  },
  MANAGER_VERIFIED: {
    label: "Mgr Verified",
    dot: "bg-blue-500",
    bg: "bg-blue-50 dark:bg-blue-500/15",
    text: "text-blue-700 dark:text-blue-300",
  },
  MANAGER_ACKNOWLEDGED: {
    label: "Mgr Acknowledged",
    dot: "bg-blue-500",
    bg: "bg-blue-50 dark:bg-blue-500/15",
    text: "text-blue-700 dark:text-blue-300",
  },
  APPROVED: {
    label: "Approved",
    dot: "bg-emerald-500",
    bg: "bg-emerald-50 dark:bg-emerald-500/15",
    text: "text-emerald-700 dark:text-emerald-300",
  },
  CONFIRMED: {
    label: "Confirmed",
    dot: "bg-emerald-500",
    bg: "bg-emerald-50 dark:bg-emerald-500/15",
    text: "text-emerald-700 dark:text-emerald-300",
  },
  SUBMITTED: {
    label: "Submitted",
    dot: "bg-blue-500",
    bg: "bg-blue-50 dark:bg-blue-500/15",
    text: "text-blue-700 dark:text-blue-300",
  },
  SUBMITTED_TO_GODOWN: {
    label: "At Godown",
    dot: "bg-blue-500",
    bg: "bg-blue-50 dark:bg-blue-500/15",
    text: "text-blue-700 dark:text-blue-300",
  },
  VERIFIED_BY_GODOWN: {
    label: "Yard Verified",
    dot: "bg-violet-500",
    bg: "bg-violet-50 dark:bg-violet-500/15",
    text: "text-violet-700 dark:text-violet-300",
  },
  FULFILLED: {
    label: "Loaded",
    dot: "bg-emerald-500",
    bg: "bg-emerald-50 dark:bg-emerald-500/15",
    text: "text-emerald-700 dark:text-emerald-300",
  },
  LOADED: {
    label: "Loaded",
    dot: "bg-blue-500",
    bg: "bg-blue-50 dark:bg-blue-500/15",
    text: "text-blue-700 dark:text-blue-300",
  },
  OUT_FOR_DELIVERY: {
    label: "Out For Delivery",
    dot: "bg-amber-500",
    bg: "bg-amber-50 dark:bg-amber-500/15",
    text: "text-amber-700 dark:text-amber-300",
  },
  RETURNED: {
    label: "Returned",
    dot: "bg-emerald-500",
    bg: "bg-emerald-50 dark:bg-emerald-500/15",
    text: "text-emerald-700 dark:text-emerald-300",
  },
  PARTIAL_RETURN: {
    label: "Partial Return",
    dot: "bg-rose-500",
    bg: "bg-rose-50 dark:bg-rose-500/15",
    text: "text-rose-700 dark:text-rose-300",
  },
  PRESENT: {
    label: "Present",
    dot: "bg-emerald-500",
    bg: "bg-emerald-50 dark:bg-emerald-500/15",
    text: "text-emerald-700 dark:text-emerald-300",
  },
  HALF_DAY: {
    label: "Half Day",
    dot: "bg-amber-500",
    bg: "bg-amber-50 dark:bg-amber-500/15",
    text: "text-amber-700 dark:text-amber-300",
  },
  ON_LEAVE: {
    label: "On Leave",
    dot: "bg-blue-500",
    bg: "bg-blue-50 dark:bg-blue-500/15",
    text: "text-blue-700 dark:text-blue-300",
  },
  ABSENT: {
    label: "Absent",
    dot: "bg-rose-500",
    bg: "bg-rose-50 dark:bg-rose-500/15",
    text: "text-rose-700 dark:text-rose-300",
  },
  UNPUNCHED: {
    label: "Unpunched",
    dot: "bg-slate-400",
    bg: "bg-slate-100 dark:bg-slate-800",
    text: "text-slate-600 dark:text-slate-300",
  },
  REJECTED: {
    label: "Rejected",
    dot: "bg-rose-500",
    bg: "bg-rose-50 dark:bg-rose-500/15",
    text: "text-rose-700 dark:text-rose-300",
  },
  CORRECTION_NEEDED: {
    label: "Correction",
    dot: "bg-orange-500",
    bg: "bg-orange-50 dark:bg-orange-500/15",
    text: "text-orange-700 dark:text-orange-300",
  },
  PAID: {
    label: "Paid",
    dot: "bg-emerald-500",
    bg: "bg-emerald-50 dark:bg-emerald-500/15",
    text: "text-emerald-700 dark:text-emerald-300",
  },
  CASH: {
    label: "Cash",
    dot: "bg-emerald-500",
    bg: "bg-emerald-50 dark:bg-emerald-500/15",
    text: "text-emerald-700 dark:text-emerald-300",
  },
  UPI: {
    label: "UPI",
    dot: "bg-blue-500",
    bg: "bg-blue-50 dark:bg-blue-500/15",
    text: "text-blue-700 dark:text-blue-300",
  },
  ONLINE: {
    label: "Online",
    dot: "bg-blue-500",
    bg: "bg-blue-50 dark:bg-blue-500/15",
    text: "text-blue-700 dark:text-blue-300",
  },
  UDHARI: {
    label: "Udhari",
    dot: "bg-amber-500",
    bg: "bg-amber-50 dark:bg-amber-500/15",
    text: "text-amber-700 dark:text-amber-300",
  },
  CREDIT: {
    label: "Credit",
    dot: "bg-amber-500",
    bg: "bg-amber-50 dark:bg-amber-500/15",
    text: "text-amber-700 dark:text-amber-300",
  },
};

export function ErpStatusChip({ status, label }: { status: string; label?: string }) {
  const key = status.toUpperCase();
  const cfg = STATUS_STYLE_MAP[key] ?? {
    label: status
      .toLowerCase()
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase()),
    dot: "bg-slate-400",
    bg: "bg-slate-100 dark:bg-slate-800",
    text: "text-slate-700 dark:text-slate-300",
  };
  return (
    <span className={cn("inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap", cfg.bg, cfg.text)}>
      <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", cfg.dot)} />
      {label ?? cfg.label}
    </span>
  );
}

export function ErpDeltaChip({ delta, label }: { delta: number | null; label: string }) {
  if (delta === null) {
    return <span className="text-[11px] text-slate-400 dark:text-slate-500">{label}</span>;
  }
  const positive = delta >= 0;
  return (
    <span className="inline-flex items-center gap-1 text-[11px]">
      <span
        className={cn(
          "inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-mono tabular-nums font-semibold",
          positive
            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
            : "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
        )}
      >
        {positive ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
        {positive ? `+${delta}%` : `${delta}%`}
      </span>
      <span className="text-slate-400 dark:text-slate-500">{label}</span>
    </span>
  );
}

export function ErpCircularProgressRing({
  pct,
  color = "#2563EB",
  size = 38,
}: {
  pct: number;
  color?: string;
  size?: number;
}) {
  const stroke = 3.5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="text-slate-100 dark:text-slate-800"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute text-[10px] font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-200">
        {clamped}%
      </span>
    </div>
  );
}

export function ErpPeriodSwitcher({
  value,
  onChange,
}: {
  value: ErpTimeWindow;
  onChange: (w: ErpTimeWindow) => void;
}) {
  return (
    <div
      className="inline-flex items-center p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
      role="group"
      aria-label="Time window"
    >
      {(
        [
          { id: "today", label: "Today" },
          { id: "7d", label: "Last 7 Days" },
          { id: "30d", label: "Last 30 Days" },
        ] as const
      ).map((w) => (
        <button
          key={w.id}
          type="button"
          suppressHydrationWarning
          onClick={() => onChange(w.id)}
          className={cn(
            "px-2.5 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer",
            value === w.id
              ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
              : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
          )}
        >
          {w.label}
        </button>
      ))}
    </div>
  );
}

export function ErpSparklineKpiCard({
  label,
  value,
  accentColor,
  icon,
  iconBgClass,
  delta,
  deltaLabel,
  subItems,
  sparkData,
  dataKey,
  mounted,
}: {
  label: string;
  value: string;
  accentColor: string;
  icon: ReactNode;
  iconBgClass?: string;
  delta: number | null;
  deltaLabel: string;
  subItems: string[];
  sparkData: Array<Record<string, string | number>>;
  dataKey: string;
  mounted: boolean;
}) {
  const gradId = useId().replace(/:/g, "");
  return (
    <div
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden flex-1 flex flex-col justify-between"
      style={{ borderTopWidth: "2px", borderTopColor: accentColor }}
    >
      <div className="p-4 pb-2 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
            <p className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white font-mono tabular-nums mt-1">
              {value}
            </p>
          </div>
          <div
            className={cn("w-8 h-8 rounded-md flex items-center justify-center shrink-0", iconBgClass)}
            style={iconBgClass ? undefined : { backgroundColor: `${accentColor}14`, color: accentColor }}
          >
            {icon}
          </div>
        </div>
        <ErpDeltaChip delta={delta} label={deltaLabel} />
        {subItems.length > 0 && (
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums pt-1">
            {subItems.map((item, i) => (
              <span key={i}>{item}</span>
            ))}
          </div>
        )}
      </div>

      <div className="h-[58px] w-full">
        {mounted && (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <AreaChart data={sparkData} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={accentColor} stopOpacity={0.24} />
                  <stop offset="95%" stopColor={accentColor} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <Area
                type="monotone"
                dataKey={dataKey}
                stroke={accentColor}
                strokeWidth={2}
                fill={`url(#${gradId})`}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

export function ErpMiniStatTile({
  label,
  value,
  unit,
  subtext,
  icon,
  href,
  accentColor,
}: {
  label: string;
  value: string | number;
  unit?: string;
  subtext: string;
  icon: ReactNode;
  href?: string;
  accentColor?: string;
}) {
  const inner = (
    <>
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
        <span className="font-medium truncate">{label}</span>
        {icon}
      </div>
      <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
        {value}
        {unit && <span className="text-xs font-normal text-slate-400 ml-1">{unit}</span>}
      </p>
      <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
        {subtext}
      </p>
    </>
  );

  const cls = cn(
    "rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-3.5 transition-colors space-y-1.5 block",
    href && "hover:border-slate-300 dark:hover:border-slate-700"
  );
  const style = accentColor ? { borderTopWidth: "2px", borderTopColor: accentColor } : undefined;

  if (href) {
    return (
      <Link href={href} className={cls} style={style}>
        {inner}
      </Link>
    );
  }
  return (
    <div className={cls} style={style}>
      {inner}
    </div>
  );
}

interface DashboardHeaderProps {
  title: string;
  agency: Pick<DashboardAgencyMeta, "name" | "oilCompany" | "distributorCode" | "themeColor">;
  todayDisplay: string;
  lastSyncedTime: string;
  autoSync: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  onToggleAutoSync: () => void;
  windowKey?: ErpTimeWindow;
  onWindowChange?: (w: ErpTimeWindow) => void;
  actions?: ReactNode;
}

export function ErpDashboardHeader({
  title,
  agency,
  todayDisplay,
  lastSyncedTime,
  autoSync,
  isRefreshing,
  onRefresh,
  onToggleAutoSync,
  windowKey,
  onWindowChange,
  actions,
}: DashboardHeaderProps) {
  const brand = agency.themeColor || "#2563EB";
  return (
    <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          {title}
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{agency.name}</span>
          <span>({todayDisplay})</span>
          {agency.oilCompany && (
            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-medium">
              {agency.oilCompany}
              {agency.distributorCode ? ` #${agency.distributorCode}` : ""}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            <span
              className={cn(
                "w-1.5 h-1.5 rounded-full",
                autoSync ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
              )}
            />
            Synced {lastSyncedTime}
          </span>
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          suppressHydrationWarning
          onClick={onRefresh}
          title="Refresh live data"
          className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <RefreshCw
            className={cn("w-3.5 h-3.5 text-slate-500", isRefreshing && "animate-spin")}
            style={isRefreshing ? { color: brand } : undefined}
          />
          <span className="hidden sm:inline">{isRefreshing ? "Syncing" : "Refresh"}</span>
        </button>

        <button
          type="button"
          suppressHydrationWarning
          onClick={onToggleAutoSync}
          className={cn(
            "inline-flex items-center gap-1.5 h-9 px-2.5 rounded-md border text-xs font-medium transition-colors cursor-pointer",
            autoSync
              ? "border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400"
          )}
          title="Toggle 30-second live auto-sync"
        >
          <span>{autoSync ? "Live 30s" : "Paused"}</span>
        </button>

        {windowKey && onWindowChange && (
          <ErpPeriodSwitcher value={windowKey} onChange={onWindowChange} />
        )}

        {actions}
      </div>
    </header>
  );
}

export function ErpQuickNavBar({
  items,
  brand,
  label = "Quick Navigation",
}: {
  items: Array<{ label: string; href: string; icon: ReactNode; badge?: number }>;
  brand: string;
  label?: string;
}) {
  if (items.length === 0) return null;
  return (
    <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{label}</span>
      <div className="flex flex-wrap items-center gap-2">
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
          >
            <span style={{ color: brand }} className="inline-flex items-center">
              {item.icon}
            </span>
            <span>{item.label}</span>
            {item.badge !== undefined && item.badge > 0 && (
              <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-rose-600 text-white tabular-nums">
                {item.badge}
              </span>
            )}
          </Link>
        ))}
      </div>
    </section>
  );
}
