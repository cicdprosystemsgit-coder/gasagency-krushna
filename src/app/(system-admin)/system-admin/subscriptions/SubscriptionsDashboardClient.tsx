"use client";

/**
 * Superadmin subscription & access control (docs/SUBSCRIPTION_LOCK_PLAN.md §6).
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle, Building2, CheckCircle2, Clock, DollarSign, HelpCircle, Lock, Search, Settings2,
} from "lucide-react";
import type { AgencyAccessRow } from "@/app/actions/subscription";
import { PLANS, normalizePlanKey } from "@/lib/plans";
import { formatCurrency } from "@/lib/utils";
import { Modal } from "@/components/ui/Modal";
import { AccessBadge } from "@/components/subscription/AccessBadge";
import { AgencyAccessPanel } from "@/components/subscription/AgencyAccessPanel";

type Stats = {
  total: number; paid: number; trial: number; expiring: number; grace: number;
  locked: number; unmanaged: number; mrr: number; arr: number;
};

type Filter = "all" | "expiring" | "grace" | "locked" | "unmanaged";

const FILTERS: { key: Filter; label: string; match: (a: AgencyAccessRow) => boolean }[] = [
  { key: "all",       label: "All",          match: () => true },
  { key: "expiring",  label: "Expiring ≤7d", match: (a) => a.access.state === "EXPIRING_SOON" },
  { key: "grace",     label: "In grace",     match: (a) => a.access.state === "GRACE" },
  { key: "locked",    label: "Read-only",    match: (a) => a.access.state === "LOCKED" },
  { key: "unmanaged", label: "Not tracked",  match: (a) => a.access.reason === "UNMANAGED" },
];

function fmtDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function expiryNote(a: AgencyAccessRow): string {
  const { access } = a;
  if (access.reason === "UNMANAGED") return "No plan recorded";
  if (access.reason === "MANUAL_LOCK") return "Locked manually";
  if (access.reason === "OVERRIDE") return access.overrideUntil ? `Override until ${fmtDate(access.overrideUntil)}` : "Override, no end";
  if (access.daysLeft === null) return "";
  if (access.daysLeft > 0) return `${access.daysLeft} day${access.daysLeft === 1 ? "" : "s"} left`;
  if (access.daysLeft === 0) return "Ends today";
  return `Expired ${-access.daysLeft} day${access.daysLeft === -1 ? "" : "s"} ago`;
}

export function SubscriptionsDashboardClient({ stats, agencies }: { stats: Stats; agencies: AgencyAccessRow[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const visible = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter)!;
    const q = query.trim().toLowerCase();
    return agencies.filter(
      (a) => f.match(a) && (!q || [a.name, a.ownerName, a.email, a.phone].some((v) => v?.toLowerCase().includes(q)))
    );
  }, [agencies, filter, query]);

  // Re-read the row from props so the panel shows fresh data after router.refresh().
  const selected = agencies.find((a) => a.id === selectedId) ?? null;

  const cards = [
    { label: "Total agencies", value: stats.total, icon: Building2, color: "#2563EB" },
    { label: "Paid", value: stats.paid, icon: CheckCircle2, color: "#16A34A" },
    { label: "On trial", value: stats.trial, icon: Clock, color: "#0891B2" },
    { label: "Expiring ≤7 days", value: stats.expiring, icon: Clock, color: "#CA8A04", filter: "expiring" as Filter },
    { label: "In grace period", value: stats.grace, icon: AlertTriangle, color: "#EA580C", filter: "grace" as Filter },
    { label: "Read-only (locked)", value: stats.locked, icon: Lock, color: "#DC2626", filter: "locked" as Filter },
    { label: "Not tracked", value: stats.unmanaged, icon: HelpCircle, color: "#71717A", filter: "unmanaged" as Filter },
    { label: "MRR · ARR", value: `${formatCurrency(stats.mrr)} · ${formatCurrency(stats.arr)}`, icon: DollarSign, color: "#7C3AED" },
  ];

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[17px] font-semibold tracking-tight text-zinc-900">Subscriptions & Access</h1>
          <p className="text-[13px] mt-0.5 text-zinc-500">
            Plans, expiry and read-only lock for every agency. Expired agencies keep viewing their data but cannot make changes.
          </p>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        {cards.map((c) => {
          const clickable = !!c.filter;
          const active = clickable && filter === c.filter;
          return (
            <button
              key={c.label}
              type="button"
              disabled={!clickable}
              onClick={() => clickable && setFilter(active ? "all" : c.filter!)}
              className={`card p-4 text-left transition-shadow ${clickable ? "hover:shadow-md cursor-pointer" : "cursor-default"}`}
              style={active ? { borderColor: c.color, boxShadow: `0 0 0 1px ${c.color}` } : undefined}
            >
              <div className="flex items-start justify-between mb-2">
                <p className="text-[12px] text-zinc-500">{c.label}</p>
                <div className="w-7 h-7 rounded-lg flex items-center justify-center" style={{ background: c.color + "15", color: c.color }}>
                  <c.icon className="w-4 h-4" />
                </div>
              </div>
              <p className="text-[18px] font-bold text-zinc-900">{c.value}</p>
            </button>
          );
        })}
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="card-section flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1">
            {FILTERS.map((f) => {
              const n = agencies.filter(f.match).length;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFilter(f.key)}
                  className={`h-7 px-2.5 rounded-md text-[12px] font-medium transition-colors ${
                    filter === f.key ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"
                  }`}
                >
                  {f.label} <span className="opacity-60">{n}</span>
                </button>
              );
            })}
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search agency, owner, phone"
              className="h-8 pl-8 pr-3 w-60 rounded-md border border-zinc-300 text-[13px] focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>
        </div>

        {visible.length === 0 ? (
          <p className="px-4 py-10 text-center text-[13px] text-zinc-400">No agencies match this filter.</p>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="block md:hidden divide-y divide-zinc-200">
              {visible.map((a) => (
                <div key={`m-${a.id}`} className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-[13px] text-zinc-900 truncate">{a.name}</p>
                      <p className="text-[11px] text-zinc-400 truncate">{a.ownerName} · {a.phone}</p>
                    </div>
                    <AccessBadge access={a.access} />
                  </div>
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="capitalize text-zinc-700">{a.access.plan ?? a.subscriptionPlan} · {fmtDate(a.access.expiresAt)}</span>
                    <button type="button" onClick={() => setSelectedId(a.id)}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-[12px] font-semibold text-indigo-700 border border-indigo-200 hover:bg-indigo-50">
                      <Settings2 className="w-3.5 h-3.5" /> Manage
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="table">
                <thead>
                  <tr><th>Agency</th><th>Plan</th><th>Expires</th><th>Access</th><th className="text-right">Actions</th></tr>
                </thead>
                <tbody>
                  {visible.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <Link href={`/system-admin/agencies/${a.id}`} className="font-medium text-[13px] text-zinc-900 hover:text-indigo-600">{a.name}</Link>
                        <p className="text-[11px] text-zinc-400">{a.ownerName} · {a.phone}</p>
                      </td>
                      <td>
                        <span className="text-[12px] font-medium capitalize" style={{ color: PLANS[normalizePlanKey(a.access.plan ?? a.subscriptionPlan)].color }}>
                          {a.access.plan ?? a.subscriptionPlan}
                        </span>
                        {a.subscription && <p className="text-[11px] text-zinc-400 capitalize">{a.subscription.billingCycle}</p>}
                      </td>
                      <td>
                        <p className="text-[12px] text-zinc-800">{fmtDate(a.access.expiresAt)}</p>
                        <p className="text-[11px] text-zinc-400">{expiryNote(a)}</p>
                      </td>
                      <td>
                        <AccessBadge access={a.access} />
                        {a.status !== "ACTIVE" && (
                          <p className="text-[10px] text-zinc-400 mt-0.5">Agency status: {a.status.toLowerCase().replace("_", " ")}</p>
                        )}
                      </td>
                      <td className="text-right">
                        <button type="button" onClick={() => setSelectedId(a.id)}
                          className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-[12px] font-semibold text-indigo-700 border border-indigo-200 hover:bg-indigo-50">
                          <Settings2 className="w-3.5 h-3.5" /> Manage access
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <Modal
        isOpen={!!selected}
        onClose={() => setSelectedId(null)}
        title={selected ? `Manage access · ${selected.name}` : "Manage access"}
        subtitle={selected ? `${selected.ownerName} · ${selected.email}` : undefined}
        size="lg"
      >
        {selected && <AgencyAccessPanel key={selected.id} agency={selected} />}
      </Modal>
    </div>
  );
}
