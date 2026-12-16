"use client";

import { useState, useTransition } from "react";
import { MessageSquarePlus, CheckCircle2, Clock, AlertCircle, XCircle, Filter } from "lucide-react";
import { formatDate } from "@/lib/utils";

type Complaint = {
  id: string; category: string; description: string; status: string;
  createdAt: string; resolvedAt: string | null;
  customer: { name: string; phone: string; customerCode: string | null };
  resolvedBy: { name: string } | null;
};

const STATUS_CONFIG: Record<string, { label: string; cls: string; activeCls: string; icon: React.ReactNode }> = {
  OPEN:        { label: "Open",        cls: "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60",       activeCls: "bg-rose-600 text-white border-rose-600",       icon: <AlertCircle className="w-3 h-3" /> },
  IN_PROGRESS: { label: "In Progress", cls: "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60", activeCls: "bg-amber-600 text-white border-amber-600",     icon: <Clock className="w-3 h-3" /> },
  RESOLVED:    { label: "Resolved",    cls: "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60", activeCls: "bg-emerald-600 text-white border-emerald-600", icon: <CheckCircle2 className="w-3 h-3" /> },
  CLOSED:      { label: "Closed",      cls: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700",    activeCls: "bg-slate-700 text-white border-slate-700",     icon: <XCircle className="w-3 h-3" /> },
};

async function updateStatus(id: string, status: string, resolvedById?: string) {
  const response = await fetch("/api/complaints/update", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, status, resolvedById }),
  });
  return response.json();
}

type Props = { complaints: Complaint[]; role: string; userId: string };

export function ComplaintsClient({ complaints: initial, role, userId }: Props) {
  const [complaints, setComplaints] = useState<Complaint[]>(initial);
  const [filterStatus, setFilterStatus] = useState("ALL");
  const [isPending, startTransition] = useTransition();

  const filtered = filterStatus === "ALL" ? complaints : complaints.filter((c) => c.status === filterStatus);

  const counts = {
    ALL: complaints.length,
    OPEN: complaints.filter((c) => c.status === "OPEN").length,
    IN_PROGRESS: complaints.filter((c) => c.status === "IN_PROGRESS").length,
    RESOLVED: complaints.filter((c) => c.status === "RESOLVED").length,
  };

  const handleStatusChange = (id: string, newStatus: string) => {
    startTransition(async () => {
      await updateStatus(id, newStatus, newStatus === "RESOLVED" ? userId : undefined);
      setComplaints((prev) =>
        prev.map((c) =>
          c.id === id
            ? { ...c, status: newStatus, resolvedAt: newStatus === "RESOLVED" ? new Date().toISOString() : c.resolvedAt }
            : c
        )
      );
    });
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 sm:px-5 py-3.5 flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">Customer Complaints</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Track and resolve customer issues</p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/50 text-xs font-semibold font-mono tabular-nums text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
          {counts.OPEN} open
        </div>
      </div>

      {/* Status filter pills */}
      <div className="inline-flex flex-wrap gap-0.5 p-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
        {(["ALL", "OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const).map((s) => {
          const cfg = s === "ALL" ? null : STATUS_CONFIG[s];
          const count = s === "ALL" ? counts.ALL : counts[s as keyof typeof counts] ?? 0;
          const isActive = filterStatus === s;
          return (
            <button
              type="button"
              key={s}
              onClick={() => setFilterStatus(s)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${isActive ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}
            >
              {cfg?.icon} {s === "ALL" ? "All" : cfg?.label} <span className="font-mono tabular-nums opacity-70">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Table */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
              <MessageSquarePlus className="w-6 h-6 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              No complaints in this category
            </div>
          ) : filtered.map((c) => {
            const cfg = STATUS_CONFIG[c.status] ?? STATUS_CONFIG.OPEN;
            return (
              <div key={`mob-cmp-${c.id}`} className="p-3.5 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[13px] text-slate-900 dark:text-slate-100 truncate">{c.customer.name}</p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">{c.customer.phone} · {formatDate(new Date(c.createdAt))}</p>
                  </div>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${cfg.cls}`}>
                    {cfg.icon} {cfg.label}
                  </span>
                </div>
                <span className="inline-flex px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[11px] font-medium">
                  {c.category.replace(/_/g, " ")}
                </span>
                <p className="text-slate-600 dark:text-slate-300 break-words">{c.description}</p>
                {c.status !== "CLOSED" && c.status !== "RESOLVED" ? (
                  <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {c.status === "OPEN" && (
                      <button type="button" onClick={() => handleStatusChange(c.id, "IN_PROGRESS")} disabled={isPending} className="text-[11px] px-2.5 py-1 rounded-md font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60">Start</button>
                    )}
                    <button type="button" onClick={() => handleStatusChange(c.id, "RESOLVED")} disabled={isPending} className="text-[11px] px-2.5 py-1 rounded-md font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60">Resolve</button>
                    <button type="button" onClick={() => handleStatusChange(c.id, "CLOSED")} disabled={isPending} className="text-[11px] px-2.5 py-1 rounded-md font-semibold text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">Close</button>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    {c.resolvedBy?.name ? `Resolved by ${c.resolvedBy.name}` : ""} {c.resolvedAt ? `on ${formatDate(new Date(c.resolvedAt))}` : ""}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
              {["Customer", "Category", "Description", "Status", "Raised", "Resolved By", "Actions"].map((h) => (
                <th key={h} className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.length === 0 ? (
              <tr><td colSpan={7} className="py-12 text-center text-xs text-slate-400 dark:text-slate-500">
                <MessageSquarePlus className="w-6 h-6 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                No complaints in this category
              </td></tr>
            ) : filtered.map((c) => {
              const cfg = STATUS_CONFIG[c.status] ?? STATUS_CONFIG.OPEN;
              return (
                <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="px-4 py-3">
                    <div>
                      <p className="font-semibold text-[13px] text-slate-900 dark:text-slate-100">{c.customer.name}</p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">{c.customer.phone}</p>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[11px] font-medium">
                      {c.category.replace(/_/g, " ")}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-xs max-w-[220px] truncate text-slate-600 dark:text-slate-300" title={c.description}>{c.description}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold w-fit ${cfg.cls}`}>
                      {cfg.icon} {cfg.label}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">{formatDate(new Date(c.createdAt))}</td>
                  <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">{c.resolvedBy?.name ?? "—"}</td>
                  <td className="px-4 py-3">
                    {c.status !== "CLOSED" && c.status !== "RESOLVED" && (
                      <div className="flex items-center gap-1">
                        {c.status === "OPEN" && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(c.id, "IN_PROGRESS")}
                            disabled={isPending}
                            className="text-[11px] px-2 py-1 rounded-md font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
                          >
                            Start
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleStatusChange(c.id, "RESOLVED")}
                          disabled={isPending}
                          className="text-[11px] px-2 py-1 rounded-md font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
                        >
                          Resolve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStatusChange(c.id, "CLOSED")}
                          disabled={isPending}
                          className="text-[11px] px-2 py-1 rounded-md font-semibold text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                        >
                          Close
                        </button>
                      </div>
                    )}
                    {(c.status === "RESOLVED" || c.status === "CLOSED") && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                        {c.resolvedAt ? formatDate(new Date(c.resolvedAt)) : "—"}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}
