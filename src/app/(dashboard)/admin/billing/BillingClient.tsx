"use client";

import { useState } from "react";
import { createCashfreeOrder } from "@/app/actions/cashfree";
import { Check, Zap, Crown, Building2, Clock, AlertTriangle, Receipt } from "lucide-react";

declare global {
  interface Window {
    Cashfree?: (config: { mode: string }) => {
      checkout: (opts: { paymentSessionId: string; redirectTarget: string }) => Promise<void>;
    };
  }
}

type Plan = {
  name: string;
  price: { monthly: number; yearly: number };
  maxUsers: number;
  features: readonly string[];
  color: string;
};

type Transaction = {
  id: string;
  orderId: string;
  amount: number;
  plan: string;
  billingCycle: string;
  status: string;
  createdAt: string;
};

type SubscriptionStatus = {
  active: boolean;
  plan?: string;
  type?: string;
  trialDaysLeft?: number;
  reason?: string;
};

interface BillingClientProps {
  currentPlan: string;
  subscriptionStatus: SubscriptionStatus;
  subscription: {
    plan: string;
    billingCycle: string;
    endDate: string;
    isActive: boolean;
    amount: number;
  } | null;
  plans: Record<string, Plan>;
  transactions: Transaction[];
}

const PLAN_ICONS: Record<string, React.ReactNode> = {
  basic:        <Zap className="w-5 h-5" />,
  professional: <Crown className="w-5 h-5" />,
  enterprise:   <Building2 className="w-5 h-5" />,
};

const STATUS_STYLES: Record<string, string> = {
  ACTIVE:  "bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60",
  PAID:    "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60",
  FAILED:  "bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60",
  EXPIRED: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700",
};

function formatINR(amount: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);
}

export function BillingClient({
  currentPlan,
  subscriptionStatus,
  subscription,
  plans,
  transactions,
}: BillingClientProps) {
  const [cycle, setCycle]       = useState<"monthly" | "yearly">("monthly");
  const [loading, setLoading]   = useState<string | null>(null);
  const [error, setError]       = useState<string | null>(null);

  async function handleUpgrade(plan: "basic" | "professional" | "enterprise") {
    setError(null);
    setLoading(plan);

    try {
      const result = await createCashfreeOrder(plan, cycle);

      if ("error" in result) {
        setError(result.error ?? "Failed to create order");
        return;
      }

      // Load Cashfree JS SDK on demand
      if (!window.Cashfree) {
        await new Promise<void>((resolve, reject) => {
          const s = document.createElement("script");
          s.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
          s.onload  = () => resolve();
          s.onerror = () => reject(new Error("Failed to load Cashfree SDK"));
          document.head.appendChild(s);
        });
      }

      const cashfree = window.Cashfree!({ mode: "sandbox" });
      await cashfree.checkout({
        paymentSessionId: result.paymentSessionId,
        redirectTarget:   "_self",
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setLoading(null);
    }
  }

  const yearlyDiscount = Math.round((1 - 10 / 12) * 100); // ≈ 17%

  return (
    <div className="space-y-6">
      {/* ── Current status banner ───────────────────────────────────── */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4" style={{ borderTopColor: plans[currentPlan]?.color ?? "#2563EB" }}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-md flex items-center justify-center text-white text-sm font-bold shrink-0"
               style={{ backgroundColor: plans[currentPlan]?.color ?? "#6B7280" }}>
            {PLAN_ICONS[currentPlan]}
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              {plans[currentPlan]?.name ?? "Basic"} Plan
            </p>
            {subscriptionStatus.type === "trial" && (
              <p className="text-xs font-mono tabular-nums text-amber-600 dark:text-amber-400 flex items-center gap-1 mt-0.5">
                <Clock className="w-3 h-3" />
                Trial — {subscriptionStatus.trialDaysLeft} day{subscriptionStatus.trialDaysLeft !== 1 ? "s" : ""} left
              </p>
            )}
            {subscriptionStatus.type === "paid" && subscription && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                Renews {new Date(subscription.endDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                &nbsp;·&nbsp;{subscription.billingCycle === "yearly" ? "Annual" : "Monthly"}
              </p>
            )}
            {!subscriptionStatus.active && (
              <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1 mt-0.5">
                <AlertTriangle className="w-3 h-3" /> Subscription expired — upgrade to continue
              </p>
            )}
          </div>
        </div>

        {/* Monthly / Yearly toggle */}
        <div className="inline-flex items-center gap-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5 text-xs font-semibold self-start sm:self-auto">
          <button
            onClick={() => setCycle("monthly")}
            className={`px-3 py-1.5 rounded transition-all cursor-pointer ${cycle === "monthly" ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}
          >
            Monthly
          </button>
          <button
            onClick={() => setCycle("yearly")}
            className={`px-3 py-1.5 rounded transition-all flex items-center gap-1.5 cursor-pointer ${cycle === "yearly" ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900" : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"}`}
          >
            Yearly
            <span className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] px-1.5 py-0.5 rounded font-mono tabular-nums font-semibold">
              -{yearlyDiscount}%
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 px-4 py-3 text-xs font-medium flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {/* ── Plan cards ─────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {(Object.entries(plans) as [string, Plan][]).map(([key, plan]) => {
          const price       = cycle === "yearly" ? plan.price.yearly : plan.price.monthly;
          const isCurrentPlan = key === currentPlan && subscriptionStatus.active;
          const isLoading   = loading === key;

          return (
            <div
              key={key}
              className={`rounded-lg border border-t-2 bg-white dark:bg-[#0F172A] p-5 flex flex-col transition-all ${
                isCurrentPlan ? "border-blue-500 dark:border-blue-500" : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
              }`}
              style={{ borderTopColor: plan.color }}
            >
              {/* Plan header */}
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-md flex items-center justify-center text-white shrink-0"
                       style={{ backgroundColor: plan.color }}>
                    {PLAN_ICONS[key]}
                  </div>
                  <span className="font-semibold text-sm text-slate-900 dark:text-white">{plan.name}</span>
                </div>
                {isCurrentPlan && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
                    Active
                  </span>
                )}
              </div>

              {/* Price */}
              <div className="mb-5">
                <span className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatINR(price)}
                </span>
                <span className="text-slate-400 dark:text-slate-500 text-xs ml-1 font-mono">
                  /{cycle === "yearly" ? "yr" : "mo"}
                </span>
                {cycle === "yearly" && (
                  <p className="text-xs font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                    Save {formatINR(plan.price.monthly * 12 - plan.price.yearly)} vs monthly
                  </p>
                )}
              </div>

              {/* Features */}
              <ul className="space-y-2 mb-6 flex-1">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <Check className="w-4 h-4 text-emerald-500 dark:text-emerald-400 mt-0.5 shrink-0" />
                    {f}
                  </li>
                ))}
              </ul>

              {/* CTA */}
              {isCurrentPlan ? (
                <div className="w-full py-2 rounded-md bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 text-xs font-semibold text-center">
                  Current Plan
                </div>
              ) : (
                <button
                  onClick={() => handleUpgrade(key as "basic" | "professional" | "enterprise")}
                  disabled={!!loading}
                  className="w-full py-2.5 rounded-md text-white text-xs font-semibold transition-opacity hover:opacity-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                  style={{ backgroundColor: plan.color }}
                >
                  {isLoading ? (
                    <>
                      <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                      Opening checkout…
                    </>
                  ) : (
                    key === "basic" ? "Downgrade" : "Upgrade Now"
                  )}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Payment history ─────────────────────────────────────────── */}
      {transactions.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Receipt className="w-4 h-4 text-slate-400 dark:text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Payment History</h2>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
            {/* Mobile Vertical Cards (< 768px) */}
            <div className="block md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {transactions.map((t) => (
                <div key={`mob-bill-${t.id}`} className="p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-slate-100 capitalize">
                        {plans[t.plan]?.name ?? t.plan} <span className="text-slate-400 dark:text-slate-500">({t.billingCycle})</span>
                      </p>
                      <p className="font-mono text-[10px] text-slate-400 dark:text-slate-500 truncate">{t.orderId}</p>
                    </div>
                    <span className="font-bold font-mono tabular-nums text-sm text-slate-900 dark:text-slate-100 shrink-0">{formatINR(t.amount)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {new Date(t.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                    </span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-md font-semibold ${STATUS_STYLES[t.status] ?? STATUS_STYLES.EXPIRED}`}>
                      {t.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3 text-left font-semibold">Order ID</th>
                  <th className="px-4 py-3 text-left font-semibold">Plan</th>
                  <th className="px-4 py-3 text-left font-semibold">Amount</th>
                  <th className="px-4 py-3 text-left font-semibold">Date</th>
                  <th className="px-4 py-3 text-left font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {transactions.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">{t.orderId}</td>
                    <td className="px-4 py-3 text-slate-800 dark:text-slate-200 capitalize font-medium">
                      {plans[t.plan]?.name ?? t.plan}
                      <span className="ml-1 text-xs text-slate-400 dark:text-slate-500">({t.billingCycle})</span>
                    </td>
                    <td className="px-4 py-3 text-slate-900 dark:text-white font-mono tabular-nums font-semibold">{formatINR(t.amount)}</td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {new Date(t.createdAt).toLocaleDateString("en-IN", {
                        day: "numeric", month: "short", year: "numeric",
                      })}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${STATUS_STYLES[t.status] ?? STATUS_STYLES.EXPIRED}`}>
                        {t.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
