"use client";

import Link from "next/link";
import { MotionConfig } from "framer-motion";
import { formatCurrency, cn } from "@/lib/utils";
import {
  Wallet,
  ArrowUpRight,
  ArrowDownRight,
  BookOpen,
  ArrowRightLeft,
  Building2,
  Percent,
  ListChecks,
  Landmark,
  Users,
  Activity,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
} from "recharts";
import { PersonalAccountType, PersonalTxnType } from "@/generated/prisma";
import {
  ErpMiniStatTile,
  ErpQuickNavBar,
  ErpSparklineKpiCard,
  ErpStatusChip,
  formatCompactINR,
  useMounted,
} from "@/components/dashboard/DashboardErpPrimitives";

const PALETTE = ["#2563EB", "#0D9488", "#D97706", "#7C3AED", "#E11D48", "#64748B"];
const BRAND = "#2563EB";

interface Account {
  id: string;
  name: string;
  accountType: PersonalAccountType;
  currentBalance: number;
  bankName: string | null;
  isAgencyAccount?: boolean;
}

interface Transaction {
  id: string;
  date: Date | string;
  type: PersonalTxnType;
  amount: number;
  description: string;
}

interface Udhaari {
  id: string;
  direction: string;
  totalAmount: number;
  status: string;
  recoveries: { amount: number }[];
}

interface SalaryDrawing {
  id: string;
  amount: number;
  type: string;
  employee: { name: string };
}

interface CompanyPayment {
  id: string;
  amount: number;
}

interface DashboardClientProps {
  accounts: Account[];
  transactions: Transaction[];
  udhaariList: Udhaari[];
  salaryDrawings: SalaryDrawing[];
  companyPayments: CompanyPayment[];
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string;
}

function CashflowTooltip({ active, payload, label }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs shadow-sm space-y-1">
      <p className="font-semibold text-slate-900 dark:text-white">{label}</p>
      <div className="font-mono tabular-nums space-y-0.5 text-[11px]">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex justify-between gap-4">
            <span style={{ color: entry.color }}>{entry.name}</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {formatCurrency(Number(entry.value ?? 0))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function AllocationTooltip({ active, payload }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;
  const item = payload[0];
  return (
    <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs shadow-sm">
      <p className="font-semibold text-slate-900 dark:text-white">{item?.name}</p>
      <p className="font-mono font-semibold tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
        {formatCurrency(Number(item?.value ?? 0))}
      </p>
    </div>
  );
}

export function DashboardClient({
  accounts,
  transactions,
  udhaariList,
  salaryDrawings,
  companyPayments,
}: DashboardClientProps) {
  const mounted = useMounted();

  const totalAssets = accounts
    .filter((a) => a.accountType !== "LOAN")
    .reduce((sum, a) => sum + a.currentBalance, 0);

  const totalLiabilities = accounts
    .filter((a) => a.accountType === "LOAN")
    .reduce((sum, a) => sum + a.currentBalance, 0);

  const netWorth = totalAssets - totalLiabilities;

  const agencyAccounts = accounts.filter((a) => a.isAgencyAccount);
  const totalAgencyBalance = agencyAccounts.reduce((sum, a) => sum + a.currentBalance, 0);

  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  const thisMonthTxns = transactions.filter((t) => {
    const d = new Date(t.date);
    return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
  });

  const monthlyInflow = thisMonthTxns
    .filter((t) =>
      ["INCOME", "TRANSFER_IN", "UDHAARI_RECEIVED", "AGENCY_DEPOSIT", "RECEIVED_FROM"].includes(
        t.type
      )
    )
    .reduce((sum, t) => sum + t.amount, 0);

  const monthlyOutflow = thisMonthTxns
    .filter((t) =>
      ["EXPENSE", "TRANSFER_OUT", "UDHAARI_GIVEN", "AGENCY_WITHDRAWAL", "PAID_TO"].includes(
        t.type
      )
    )
    .reduce((sum, t) => sum + t.amount, 0);

  const monthlyNet = monthlyInflow - monthlyOutflow;
  const monthlyMarginPct =
    monthlyInflow > 0 ? Math.round((monthlyNet / monthlyInflow) * 100) : monthlyOutflow > 0 ? -100 : null;

  const udhaariGivenOut = udhaariList
    .filter((u) => u.direction === "GIVEN")
    .reduce((sum, u) => {
      const recovered = u.recoveries.reduce((s, r) => s + r.amount, 0);
      return sum + (u.status === "WRITTEN_OFF" ? 0 : u.totalAmount - recovered);
    }, 0);

  const udhaariTakenOut = udhaariList
    .filter((u) => u.direction === "TAKEN")
    .reduce((sum, u) => {
      const recovered = u.recoveries.reduce((s, r) => s + r.amount, 0);
      return sum + (u.status === "WRITTEN_OFF" ? 0 : u.totalAmount - recovered);
    }, 0);

  const netUdhaari = udhaariGivenOut - udhaariTakenOut;

  const totalSalariesYTD = salaryDrawings.reduce((sum, d) => sum + d.amount, 0);
  const totalCompanyPaymentsYTD = companyPayments.reduce((sum, p) => sum + p.amount, 0);

  const assetAllocationData = accounts
    .map((a) => ({
      name: a.isAgencyAccount ? `${a.name} (Agency)` : a.name,
      value: Math.max(0, a.currentBalance),
    }))
    .filter((d) => d.value > 0);

  const totalAllocated = assetAllocationData.reduce((s, d) => s + d.value, 0);

  const monthlyTrendData = Array.from({ length: 6 }, (_, idx) => {
    const i = 5 - idx;
    const targetDate = new Date();
    targetDate.setMonth(targetDate.getMonth() - i);
    const m = targetDate.getMonth();
    const y = targetDate.getFullYear();
    const monthName = targetDate.toLocaleString("en-IN", { month: "short" });

    const filtered = transactions.filter((t) => {
      const d = new Date(t.date);
      return d.getMonth() === m && d.getFullYear() === y;
    });

    const inflow = filtered
      .filter((t) =>
        ["INCOME", "TRANSFER_IN", "UDHAARI_RECEIVED", "AGENCY_DEPOSIT", "RECEIVED_FROM"].includes(
          t.type
        )
      )
      .reduce((sum, t) => sum + t.amount, 0);

    const outflow = filtered
      .filter((t) =>
        ["EXPENSE", "TRANSFER_OUT", "UDHAARI_GIVEN", "AGENCY_WITHDRAWAL", "PAID_TO"].includes(
          t.type
        )
      )
      .reduce((sum, t) => sum + t.amount, 0);

    return {
      month: monthName,
      Inflow: inflow,
      Outflow: outflow,
      Net: inflow - outflow,
    };
  });

  const prevMonthInflow = monthlyTrendData[4]?.Inflow ?? 0;
  const inflowDeltaPct =
    prevMonthInflow > 0 ? Math.round(((monthlyInflow - prevMonthInflow) / prevMonthInflow) * 100) : null;

  const sortedAccounts = [...accounts].sort((a, b) => b.currentBalance - a.currentBalance);

  return (
    <MotionConfig reducedMotion="user">
      <div className="max-w-[1600px] mx-auto space-y-5 pb-8">
        {/* ── ROW 1: Enterprise 3-Column Analytics Hero (Matches Admin Dashboard) ── */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Col 1 (3 cols): Stacked Sparkline KPI Cards */}
          <div className="lg:col-span-3 flex flex-col gap-4">
            <ErpSparklineKpiCard
              label={`Consolidated Net Worth (${accounts.length} Ledgers)`}
              value={formatCurrency(netWorth)}
              accentColor={BRAND}
              icon={<Wallet className="w-4 h-4" />}
              delta={inflowDeltaPct}
              deltaLabel="vs prev month inflow"
              subItems={[
                `Assets ${formatCompactINR(totalAssets)}`,
                `Loans ${formatCompactINR(totalLiabilities)}`,
              ]}
              sparkData={monthlyTrendData}
              dataKey="Inflow"
              mounted={mounted}
            />

            <ErpSparklineKpiCard
              label="This Month Net Margin"
              value={`${monthlyNet >= 0 ? "+" : ""}${formatCurrency(monthlyNet)}`}
              accentColor="#D97706"
              icon={<Activity className="w-4 h-4" />}
              iconBgClass="bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300"
              delta={monthlyMarginPct}
              deltaLabel="net margin rate"
              subItems={[
                `In +${formatCompactINR(monthlyInflow)}`,
                `Out -${formatCompactINR(monthlyOutflow)}`,
              ]}
              sparkData={monthlyTrendData}
              dataKey="Outflow"
              mounted={mounted}
            />
          </div>

          {/* Col 2 (5 cols): Cash Inflow vs Outflow Area Chart */}
          <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Cash Inflow vs Outflow
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  6-month rolling ledger comparison
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" /> Inflow
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-600" /> Outflow
                </span>
              </div>
            </div>

            <div className="h-[225px] w-full min-w-0">
              {mounted ? (
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <AreaChart data={monthlyTrendData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="finInflowArea" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={BRAND} stopOpacity={0.2} />
                        <stop offset="95%" stopColor={BRAND} stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="finOutflowArea" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#D97706" stopOpacity={0.18} />
                        <stop offset="95%" stopColor="#D97706" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#64748B" }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#64748B" }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => formatCompactINR(Number(v))}
                    />
                    <Tooltip content={<CashflowTooltip />} />
                    <Area type="monotone" dataKey="Inflow" stroke={BRAND} strokeWidth={2} fill="url(#finInflowArea)" />
                    <Area type="monotone" dataKey="Outflow" stroke="#D97706" strokeWidth={2} fill="url(#finOutflowArea)" />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full w-full bg-slate-50 dark:bg-slate-900/50 rounded" />
              )}
            </div>

            <div className="pt-3 mt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>This Month In: {formatCurrency(monthlyInflow)}</span>
              <span>
                Agency Pool:{" "}
                <strong className="text-slate-800 dark:text-slate-200">
                  {formatCurrency(totalAgencyBalance)}
                </strong>
              </span>
            </div>
          </div>

          {/* Col 3 (4 cols): Asset Allocation Donut */}
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Asset Allocation
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Holdings distribution across accounts
                </p>
              </div>
              <Link
                href="/admin/accounts"
                className="text-xs font-medium hover:underline text-blue-600 dark:text-blue-400"
              >
                Manage
              </Link>
            </div>

            {assetAllocationData.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                No positive account balances configured yet.
              </div>
            ) : (
              <>
                <div className="flex items-center gap-4">
                  <div className="relative w-[136px] h-[136px] shrink-0">
                    {mounted && (
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <PieChart>
                          <Pie
                            data={assetAllocationData}
                            dataKey="value"
                            cx="50%"
                            cy="50%"
                            innerRadius={42}
                            outerRadius={60}
                            paddingAngle={3}
                            strokeWidth={0}
                          >
                            {assetAllocationData.map((_, idx) => (
                              <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />
                            ))}
                          </Pie>
                          <Tooltip content={<AllocationTooltip />} />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                    <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                      <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatCompactINR(totalAllocated)}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">Holdings</span>
                    </div>
                  </div>

                  <div className="flex-1 space-y-2 text-xs max-h-[140px] overflow-y-auto pr-1">
                    {assetAllocationData.slice(0, 6).map((d, idx) => {
                      const pct = totalAllocated > 0 ? Math.round((d.value / totalAllocated) * 100) : 0;
                      return (
                        <div key={d.name} className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 min-w-0 text-slate-600 dark:text-slate-300">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: PALETTE[idx % PALETTE.length] }}
                            />
                            <span className="truncate">{d.name}</span>
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white shrink-0">
                            {pct}%
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>{assetAllocationData.length} Funded Accounts</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {formatCurrency(totalAllocated)}
                  </span>
                </div>
              </>
            )}
          </div>
        </section>

        {/* ── ROW 2: 5-Tile Executive Financial Strip (ErpMiniStatTile) ─────────── */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <ErpMiniStatTile
            label="Total Assets"
            value={formatCompactINR(totalAssets)}
            subtext={`Loans: -${formatCompactINR(totalLiabilities)}`}
            icon={<Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
            href="/admin/accounts"
            accentColor="#10B981"
          />
          <ErpMiniStatTile
            label={`Agency Books (${agencyAccounts.length})`}
            value={formatCompactINR(totalAgencyBalance)}
            subtext="Auto-sync bank ledgers"
            icon={<Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
            href="/admin/accounts/agency-account"
            accentColor={BRAND}
          />
          <ErpMiniStatTile
            label="Udhaari Net Position"
            value={formatCompactINR(netUdhaari)}
            subtext={`Given ${formatCompactINR(udhaariGivenOut)} · Taken ${formatCompactINR(udhaariTakenOut)}`}
            icon={<BookOpen className="w-4 h-4 text-amber-600 dark:text-amber-400" />}
            href="/admin/accounts/udhaari"
            accentColor="#D97706"
          />
          <ErpMiniStatTile
            label="Salary Drawings YTD"
            value={formatCompactINR(totalSalariesYTD)}
            subtext={`${salaryDrawings.length} payroll vouchers`}
            icon={<Users className="w-4 h-4 text-violet-600 dark:text-violet-400" />}
            href="/admin/accounts/agency-account"
            accentColor="#7C3AED"
          />
          <ErpMiniStatTile
            label="Company Payouts YTD"
            value={formatCompactINR(totalCompanyPaymentsYTD)}
            subtext={`${companyPayments.length} plant remittances`}
            icon={<ArrowRightLeft className="w-4 h-4 text-teal-600 dark:text-teal-400" />}
            href="/admin/accounts/agency-account"
            accentColor="#0D9488"
          />
        </section>

        {/* ── ROW 3: Account Watchlist + Recent Transactions Ledger ─────────────── */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Active Accounts Watchlist (4 cols) */}
          <div className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden flex flex-col">
            <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Landmark className="w-4 h-4 text-slate-500" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Account Watchlist
                </h2>
              </div>
              <Link
                href="/admin/accounts"
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                View all
              </Link>
            </div>

            {sortedAccounts.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">No accounts configured yet.</div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {sortedAccounts.slice(0, 6).map((acc) => (
                  <Link
                    key={acc.id}
                    href={`/admin/accounts/${acc.id}`}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {acc.name}
                        </span>
                        {acc.isAgencyAccount && <ErpStatusChip status="PENDING" label="Agency" />}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {acc.accountType}
                        {acc.bankName ? ` · ${acc.bankName}` : ""}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "text-xs font-mono font-semibold tabular-nums shrink-0",
                        acc.accountType === "LOAN"
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-slate-900 dark:text-white"
                      )}
                    >
                      {formatCurrency(acc.currentBalance)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* Recent Personal Transactions Log (8 cols) */}
          <div className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden flex flex-col">
            <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Recent Personal Transactions
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Latest debits, credits & transfers across wallets
                </p>
              </div>
              <Link
                href="/admin/accounts"
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline shrink-0"
              >
                All Statements
              </Link>
            </div>

            {transactions.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-400">
                No transactions recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {transactions.slice(0, 6).map((t) => {
                  const isDebit = [
                    "EXPENSE",
                    "TRANSFER_OUT",
                    "UDHAARI_GIVEN",
                    "AGENCY_WITHDRAWAL",
                    "PAID_TO",
                  ].includes(t.type);

                  return (
                    <div
                      key={t.id}
                      className={cn(
                        "px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors border-l-2",
                        isDebit ? "border-l-rose-500" : "border-l-emerald-500"
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={cn(
                            "w-7 h-7 rounded-md flex items-center justify-center shrink-0",
                            isDebit
                              ? "bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400"
                              : "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          )}
                        >
                          {isDebit ? (
                            <ArrowDownRight className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            {t.description}
                          </p>
                          <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-mono">
                              {new Date(t.date).toLocaleDateString("en-IN", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}
                            </span>
                            <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-medium">
                              {t.type.replace(/_/g, " ")}
                            </span>
                          </div>
                        </div>
                      </div>

                      <span
                        className={cn(
                          "text-xs font-mono font-semibold tabular-nums shrink-0",
                          isDebit
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-emerald-600 dark:text-emerald-400"
                        )}
                      >
                        {isDebit ? "-" : "+"}
                        {formatCurrency(t.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* ── ROW 4: Quick Navigation Bar (Identical to Admin Dashboard) ─────────── */}
        <ErpQuickNavBar
          label="Finance Workspace Directory"
          brand={BRAND}
          items={[
            {
              label: "Personal Accounts",
              href: "/admin/accounts",
              icon: <Wallet className="w-3.5 h-3.5" />,
            },
            {
              label: "Agency Account",
              href: "/admin/accounts/agency-account",
              icon: <Building2 className="w-3.5 h-3.5" />,
              badge: agencyAccounts.length,
            },
            {
              label: "Fund Transfer",
              href: "/admin/accounts/transfer",
              icon: <ArrowRightLeft className="w-3.5 h-3.5" />,
            },
            {
              label: "Tax & ITR Summary",
              href: "/admin/accounts/tax-summary",
              icon: <Percent className="w-3.5 h-3.5" />,
            },
            {
              label: "Priority Checklist",
              href: "/admin/accounts/checklist",
              icon: <ListChecks className="w-3.5 h-3.5" />,
            },
            {
              label: "Udhaari Ledger",
              href: "/admin/accounts/udhaari",
              icon: <BookOpen className="w-3.5 h-3.5" />,
            },
          ]}
        />
      </div>
    </MotionConfig>
  );
}
