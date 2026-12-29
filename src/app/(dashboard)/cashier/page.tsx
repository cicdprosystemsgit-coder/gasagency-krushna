import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAgencyTodayRange } from "@/lib/utils";
import { getCashierVerificationDashboard } from "@/app/actions/cashier-verification";
import {
  calcDeltaPct,
  formatTrendLabel,
  formatTzDateDisplay,
  formatTzTimeDisplay,
  getDashboardAgencyMeta,
  toTzDateKey,
} from "@/lib/server/dashboard-agency";
import {
  CashierDashboardClient,
  type CashierDashboardData,
  type CashierLedgerRow,
  type CashierTrendPoint,
  type CashierWindowKey,
  type CashierWindowMetrics,
} from "@/components/cashier/CashierDashboardClient";

export const dynamic = "force-dynamic";

export default async function CashierDashboardPage() {
  const session = await getSession();
  if (!session || session.role !== "CASHIER" || !session.agencyId) {
    redirect("/login");
  }

  const agencyId = session.agencyId;
  const agency = await getDashboardAgencyMeta(prisma, agencyId);
  const tz = agency.timezone || "Asia/Kolkata";
  const { todayStart, todayEnd } = getAgencyTodayRange(tz);
  const todayKey = toTzDateKey(new Date(), tz);
  const sixtyDaysAgoStart = new Date(todayStart.getTime() - 59 * 24 * 60 * 60 * 1000);

  const [data, closings60d, receipts60d, officeTxns60d] = await Promise.all([
    getCashierVerificationDashboard(),
    prisma.dailyClosing.findMany({
      where: { agencyId, date: { gte: sixtyDaysAgoStart, lte: todayEnd } },
      select: {
        date: true,
        cashOnHand: true,
        totalOnlinePayment: true,
        totalUdhari: true,
        totalCollection: true,
        shortageAmount: true,
        excessAmount: true,
        cashVerified: true,
        cashierStatus: true,
      },
      orderBy: { date: "desc" },
    }),
    prisma.paymentReceipt.findMany({
      where: { agencyId, date: { gte: sixtyDaysAgoStart, lte: todayEnd } },
      select: {
        id: true,
        date: true,
        amount: true,
        paymentMode: true,
        receiptNo: true,
        customer: { select: { name: true } },
      },
      orderBy: { date: "desc" },
    }),
    prisma.officeTransaction.findMany({
      where: { agencyId, date: { gte: sixtyDaysAgoStart, lte: todayEnd } },
      select: {
        id: true,
        date: true,
        qty: true,
        amount: true,
        paymentMode: true,
        productName: true,
        customer: { select: { name: true } },
        product: { select: { name: true } },
      },
      orderBy: { date: "desc" },
    }),
  ]);

  const closing = "error" in data ? null : data.closing;
  const officeSummary = "error" in data ? null : data.officeSummary;
  const queue = "error" in data ? [] : data.queue;

  const readyToVerifyCount = queue.filter(
    (q) => Boolean(q.managerApprovedAt) && q.cashierStatus === "PENDING"
  ).length;

  const trendKeys30: string[] = [];
  const trendMap = new Map<string, CashierTrendPoint>();
  for (let i = 29; i >= 0; i--) {
    const dk = toTzDateKey(new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000), tz);
    trendKeys30.push(dk);
    trendMap.set(dk, {
      dateKey: dk,
      label: formatTrendLabel(dk),
      cash: 0,
      online: 0,
      grandTotal: 0,
    });
  }

  for (const c of closings60d) {
    const dk = toTzDateKey(new Date(c.date), tz);
    const pt = trendMap.get(dk);
    if (!pt) continue;
    pt.cash += c.cashOnHand;
    pt.online += c.totalOnlinePayment;
    pt.grandTotal += c.totalCollection + c.totalUdhari;
  }

  for (const r of receipts60d) {
    const pt = trendMap.get(toTzDateKey(new Date(r.date), tz));
    if (!pt) continue;
    if ((r.paymentMode || "").toUpperCase() === "CASH") pt.cash += r.amount;
    else pt.online += r.amount;
    pt.grandTotal += r.amount;
  }

  for (const o of officeTxns60d) {
    const pt = trendMap.get(toTzDateKey(new Date(o.date), tz));
    if (!pt) continue;
    if ((o.paymentMode || "CASH").toUpperCase() === "CASH") pt.cash += o.amount;
    else pt.online += o.amount;
    pt.grandTotal += o.amount;
  }

  const computeWindow = (days: number, offsetDays: number) => {
    const allowed = new Set<string>();
    for (let i = offsetDays; i < offsetDays + days; i++) {
      allowed.add(toTzDateKey(new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000), tz));
    }

    let cash = 0;
    let online = 0;
    let office = 0;
    let udhari = 0;
    let receiptCount = 0;
    let verifiedCount = 0;
    let totalClosingsCount = 0;

    for (const c of closings60d) {
      if (!allowed.has(toTzDateKey(new Date(c.date), tz))) continue;
      cash += c.cashOnHand;
      online += c.totalOnlinePayment;
      udhari += c.totalUdhari;
      totalClosingsCount += 1;
      if (c.cashierStatus !== "PENDING" || c.cashVerified) verifiedCount += 1;
    }

    for (const r of receipts60d) {
      if (!allowed.has(toTzDateKey(new Date(r.date), tz))) continue;
      receiptCount += 1;
      if ((r.paymentMode || "").toUpperCase() === "CASH") cash += r.amount;
      else online += r.amount;
    }

    for (const o of officeTxns60d) {
      if (!allowed.has(toTzDateKey(new Date(o.date), tz))) continue;
      office += o.amount;
    }

    const grandTotal = cash + online + office + udhari;
    return {
      metrics: {
        cash,
        online,
        office,
        udhari,
        grandTotal,
        receiptCount,
        verifiedCount,
        totalClosingsCount,
        cashDeltaPct: null as number | null,
        grandDeltaPct: null as number | null,
      },
      channels: [
        { name: "Physical Cash", amount: cash },
        { name: "UPI / Digital", amount: online },
        { name: "Office Counter", amount: office },
        { name: "Credit Udhari", amount: udhari },
      ],
    };
  };

  const wToday = computeWindow(1, 0);
  // If getCashierVerificationDashboard has active today snapshot values, align Today KPI with it
  if (closing) {
    const activeCash = closing.cashOnHand ?? 0;
    const activeOnline = closing.totalOnlinePayment ?? 0;
    const activeUdhari = closing.totalUdhari ?? 0;
    const activeOffice =
      (officeSummary?.totalAmount ?? 0) +
      (officeSummary?.receiptCash ?? 0) +
      (officeSummary?.receiptOnline ?? 0);
    wToday.metrics.cash = Math.max(wToday.metrics.cash, activeCash);
    wToday.metrics.online = Math.max(wToday.metrics.online, activeOnline);
    wToday.metrics.office = Math.max(wToday.metrics.office, activeOffice);
    wToday.metrics.udhari = Math.max(wToday.metrics.udhari, activeUdhari);
    wToday.metrics.grandTotal =
      closing.cashierReport?.grandVerifiedTotal ??
      wToday.metrics.cash + wToday.metrics.online + wToday.metrics.udhari + wToday.metrics.office;
    wToday.channels = [
      { name: "Physical Cash", amount: wToday.metrics.cash },
      { name: "UPI / Digital", amount: wToday.metrics.online },
      { name: "Office Counter", amount: wToday.metrics.office },
      { name: "Credit Udhari", amount: wToday.metrics.udhari },
    ];
  }

  const wYest = computeWindow(1, 1);
  wToday.metrics.cashDeltaPct = calcDeltaPct(wToday.metrics.cash, wYest.metrics.cash);
  wToday.metrics.grandDeltaPct = calcDeltaPct(wToday.metrics.grandTotal, wYest.metrics.grandTotal);

  const w7 = computeWindow(7, 0);
  const w7Prev = computeWindow(7, 7);
  w7.metrics.cashDeltaPct = calcDeltaPct(w7.metrics.cash, w7Prev.metrics.cash);
  w7.metrics.grandDeltaPct = calcDeltaPct(w7.metrics.grandTotal, w7Prev.metrics.grandTotal);

  const w30 = computeWindow(30, 0);
  const w30Prev = computeWindow(30, 30);
  w30.metrics.cashDeltaPct = calcDeltaPct(w30.metrics.cash, w30Prev.metrics.cash);
  w30.metrics.grandDeltaPct = calcDeltaPct(w30.metrics.grandTotal, w30Prev.metrics.grandTotal);

  const windows: Record<CashierWindowKey, CashierWindowMetrics> = {
    today: wToday.metrics,
    "7d": w7.metrics,
    "30d": w30.metrics,
  };

  const todayReceiptsCount = receipts60d.filter(
    (r) => toTzDateKey(new Date(r.date), tz) === todayKey
  ).length;
  const latestClosingRow = closings60d[0] ?? null;

  const recentLedger: CashierLedgerRow[] = [
    ...receipts60d.slice(0, 12).map((r) => ({
      id: `rcp-${r.id}`,
      kind: "RECEIPT" as const,
      title: r.customer?.name || "Customer Receipt",
      subtitle: "Payment Receipt",
      date: r.date.toISOString(),
      paymentMode: r.paymentMode || "CASH",
      amount: r.amount,
      refNo: r.receiptNo,
    })),
    ...officeTxns60d.slice(0, 12).map((o) => ({
      id: `off-${o.id}`,
      kind: "OFFICE" as const,
      title: o.customer?.name || o.product?.name || o.productName || "Counter Sale",
      subtitle: `${o.product?.name || o.productName || "Item"} · Qty ${o.qty}`,
      date: o.date.toISOString(),
      paymentMode: o.paymentMode || "CASH",
      amount: o.amount,
      refNo: null,
    })),
  ]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 16);

  const payload: CashierDashboardData = {
    cashierName: session.name,
    agency,
    todayDisplay: formatTzDateDisplay(new Date(), tz),
    lastSyncedTime: formatTzTimeDisplay(new Date(), tz),
    windows,
    trend30d: trendKeys30.map((k) => trendMap.get(k)!),
    channelMix: {
      today: wToday.channels,
      "7d": w7.channels,
      "30d": w30.channels,
    },
    kpis: {
      todayReceiptsCount,
      readyToVerifyCount,
      latestShortage: latestClosingRow?.shortageAmount ?? 0,
      latestExcess: latestClosingRow?.excessAmount ?? 0,
      latestClosingDate: latestClosingRow ? latestClosingRow.date.toISOString() : null,
      cashierStatusLabel: closing?.cashierReport
        ? closing.cashierReport.status.replace(/_/g, " ")
        : "Pending Verification",
    },
    queue: queue.map((q) => ({
      id: q.id,
      dateKey: q.dateKey,
      cashOnHand: q.cashOnHand,
      totalOnlinePayment: q.totalOnlinePayment,
      totalUdhari: q.totalUdhari,
      grandVerifiedTotal: q.grandVerifiedTotal,
      managerApprovedAt: q.managerApprovedAt ? new Date(q.managerApprovedAt).toISOString() : null,
      cashierStatus: q.cashierStatus,
      reportStatus: q.reportStatus ?? null,
    })),
    recentLedger,
  };

  return <CashierDashboardClient data={payload} />;
}
