interface StatsCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  trend?: "up" | "down" | "neutral";
  trendValue?: string;
  color?: "blue" | "green" | "orange" | "red" | "purple";
}

const iconColors: Record<string, { box: string; accent: string }> = {
  blue:   { box: "bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border-blue-200/70 dark:border-blue-800/50", accent: "#2563EB" },
  green:  { box: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200/70 dark:border-emerald-800/50", accent: "#10B981" },
  orange: { box: "bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-200/70 dark:border-amber-800/50", accent: "#D97706" },
  red:    { box: "bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-200/70 dark:border-rose-800/50", accent: "#E11D48" },
  purple: { box: "bg-violet-50 dark:bg-violet-950/40 text-violet-600 dark:text-violet-400 border-violet-200/70 dark:border-violet-800/50", accent: "#7C3AED" },
};

const trendStyles = {
  up:      { cls: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60", arrow: "↑" },
  down:    { cls: "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60", arrow: "↓" },
  neutral: { cls: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700", arrow: "→" },
};

export function StatsCard({ title, value, subtitle, icon, trend = "neutral", trendValue, color = "blue" }: StatsCardProps) {
  const ic = iconColors[color] ?? iconColors.blue;
  const tr = trendStyles[trend];

  return (
    <div
      className="rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col gap-3"
      style={{ borderTopColor: ic.accent }}
    >
      <div className="flex items-start justify-between">
        <div
          className={`w-9 h-9 rounded-md border flex items-center justify-center shrink-0 ${ic.box}`}
        >
          {icon}
        </div>
        {trendValue && (
          <span
            className={`text-[11px] font-mono tabular-nums font-semibold px-2 py-0.5 rounded-md ${tr.cls}`}
          >
            {tr.arrow} {trendValue}
          </span>
        )}
      </div>
      <div>
        <p className="text-2xl font-bold font-mono tabular-nums tracking-tight leading-none text-slate-900 dark:text-white">{value}</p>
        <p className="text-xs font-medium mt-1.5 text-slate-600 dark:text-slate-300">{title}</p>
        {subtitle && <p className="text-[11px] mt-0.5 text-slate-400 dark:text-slate-500">{subtitle}</p>}
      </div>
    </div>
  );
}
