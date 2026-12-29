import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { getAgencyTodayRange } from "@/lib/utils";
import { getTranslations } from "next-intl/server";
import { checkPermission } from "@/lib/rbac";
import { getAgencyLiveStockSummary } from "@/lib/stock-accounting";
import {
  calcDeltaPct,
  formatTrendLabel,
  formatTzDateDisplay,
  formatTzTimeDisplay,
  getDashboardAgencyMeta,
  toTzDateKey,
} from "@/lib/server/dashboard-agency";
import {
  StaffDashboardClient,
  type StaffDashboardData,
  type StaffEntryRow,
  type StaffTrendPoint,
  type StaffWindowKey,
  type StaffWindowMetrics,
} from "@/components/staff/StaffDashboardClient";

export const dynamic = "force-dynamic";

export default async function StaffDashboard() {
  const session = await getSession();
  if (!session || session.role !== "STAFF" || !session.agencyId) redirect("/login");
  const agencyId = session.agencyId;

  const t = await getTranslations("staff");
  const tNav = await getTranslations("nav");

  const [agency, hasTxn, hasCustomers, hasGst, hasInventory] = await Promise.all([
    getDashboardAgencyMeta(prisma, agencyId),
    checkPermission(session.userId, "transactions", "read"),
    checkPermission(session.userId, "customers", "read"),
    checkPermission(session.userId, "gstInvoices", "read"),
    checkPermission(session.userId, "inventory", "read"),
  ]);

  const tz = agency.timezone || "Asia/Kolkata";
  const { todayStart, todayEnd } = getAgencyTodayRange(tz);
  const sixtyDaysAgoStart = new Date(todayStart.getTime() - 59 * 24 * 60 * 60 * 1000);

  const [txns60d, sales60d, activeCustomersCount, gstInvoicesToday, stockSummary] =
    await Promise.all([
      hasTxn
        ? prisma.officeTransaction.findMany({
            where: {
              addedById: session.userId,
              agencyId,
              date: { gte: sixtyDaysAgoStart, lte: todayEnd },
            },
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
            orderBy: { createdAt: "desc" },
          })
        : Promise.resolve([]),
      hasTxn
        ? prisma.commercialSale.findMany({
            where: {
              addedById: session.userId,
              agencyId,
              date: { gte: sixtyDaysAgoStart, lte: todayEnd },
            },
            select: {
              id: true,
              date: true,
              qty: true,
              amount: true,
              cashCollected: true,
              udhariNew: true,
              productName: true,
              customer: { select: { name: true } },
              product: { select: { name: true } },
            },
            orderBy: { createdAt: "desc" },
          })
        : Promise.resolve([]),
      hasCustomers
        ? prisma.customer.count({ where: { agencyId, isActive: true, isDeleted: false } })
        : Promise.resolve(0),
      hasGst
        ? prisma.gstInvoice.count({
            where: { agencyId, date: { gte: todayStart, lte: todayEnd } },
          })
        : Promise.resolve(0),
      hasInventory ? getAgencyLiveStockSummary(agencyId, todayEnd) : Promise.resolve(null),
    ]);

  const trendKeys30: string[] = [];
  const trendMap = new Map<string, StaffTrendPoint>();
  for (let i = 29; i >= 0; i--) {
    const dk = toTzDateKey(new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000), tz);
    trendKeys30.push(dk);
    trendMap.set(dk, {
      dateKey: dk,
      label: formatTrendLabel(dk),
      officeRevenue: 0,
      commercialRevenue: 0,
      totalRevenue: 0,
      units: 0,
    });
  }

  for (const txn of txns60d) {
    const pt = trendMap.get(toTzDateKey(new Date(txn.date), tz));
    if (!pt) continue;
    pt.officeRevenue += txn.amount;
    pt.totalRevenue += txn.amount;
    pt.units += txn.qty;
  }

  for (const sale of sales60d) {
    const pt = trendMap.get(toTzDateKey(new Date(sale.date), tz));
    if (!pt) continue;
    pt.commercialRevenue += sale.amount;
    pt.totalRevenue += sale.amount;
    pt.units += sale.qty;
  }

  const computeWindow = (days: number, offsetDays: number) => {
    const allowed = new Set<string>();
    for (let i = offsetDays; i < offsetDays + days; i++) {
      allowed.add(toTzDateKey(new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000), tz));
    }

    let officeCount = 0;
    let officeTotal = 0;
    let officeQty = 0;
    let salesCount = 0;
    let salesTotal = 0;
    let salesQty = 0;
    let cash = 0;
    let online = 0;
    let udhari = 0;
    const prodMap = new Map<string, { name: string; qty: number; revenue: number }>();

    const addProd = (name: string, qty: number, rev: number) => {
      const prev = prodMap.get(name) ?? { name, qty: 0, revenue: 0 };
      prev.qty += qty;
      prev.revenue += rev;
      prodMap.set(name, prev);
    };

    for (const txn of txns60d) {
      if (!allowed.has(toTzDateKey(new Date(txn.date), tz))) continue;
      officeCount += 1;
      officeTotal += txn.amount;
      officeQty += txn.qty;
      const mode = (txn.paymentMode || "CASH").toUpperCase();
      if (mode === "CASH") cash += txn.amount;
      else if (mode === "CREDIT" || mode === "UDHARI") udhari += txn.amount;
      else online += txn.amount;
      addProd(txn.product?.name || txn.productName || "Counter Item", txn.qty, txn.amount);
    }

    for (const sale of sales60d) {
      if (!allowed.has(toTzDateKey(new Date(sale.date), tz))) continue;
      salesCount += 1;
      salesTotal += sale.amount;
      salesQty += sale.qty;
      cash += sale.cashCollected;
      udhari += sale.udhariNew;
      addProd(sale.product?.name || sale.productName || "Commercial", sale.qty, sale.amount);
    }

    return {
      metrics: {
        officeCount,
        officeTotal,
        officeQty,
        salesCount,
        salesTotal,
        salesQty,
        combinedTotal: officeTotal + salesTotal,
        combinedCount: officeCount + salesCount,
        totalUnits: officeQty + salesQty,
        cash,
        online,
        udhari,
        revenueDeltaPct: null as number | null,
        unitsDeltaPct: null as number | null,
      },
      products: Array.from(prodMap.values()).sort((a, b) => b.qty - a.qty).slice(0, 6),
    };
  };

  const wToday = computeWindow(1, 0);
  const wYest = computeWindow(1, 1);
  wToday.metrics.revenueDeltaPct = calcDeltaPct(wToday.metrics.combinedTotal, wYest.metrics.combinedTotal);
  wToday.metrics.unitsDeltaPct = calcDeltaPct(wToday.metrics.totalUnits, wYest.metrics.totalUnits);

  const w7 = computeWindow(7, 0);
  const w7Prev = computeWindow(7, 7);
  w7.metrics.revenueDeltaPct = calcDeltaPct(w7.metrics.combinedTotal, w7Prev.metrics.combinedTotal);
  w7.metrics.unitsDeltaPct = calcDeltaPct(w7.metrics.totalUnits, w7Prev.metrics.totalUnits);

  const w30 = computeWindow(30, 0);
  const w30Prev = computeWindow(30, 30);
  w30.metrics.revenueDeltaPct = calcDeltaPct(w30.metrics.combinedTotal, w30Prev.metrics.combinedTotal);
  w30.metrics.unitsDeltaPct = calcDeltaPct(w30.metrics.totalUnits, w30Prev.metrics.totalUnits);

  const windows: Record<StaffWindowKey, StaffWindowMetrics> = {
    today: wToday.metrics,
    "7d": w7.metrics,
    "30d": w30.metrics,
  };

  const recentEntries: StaffEntryRow[] = [
    ...txns60d.slice(0, 15).map((txn) => ({
      id: `off-${txn.id}`,
      kind: "OFFICE" as const,
      title: txn.customer?.name || txn.product?.name || txn.productName || "Office Counter",
      subtitle: txn.product?.name || txn.productName || "Counter Sale",
      date: txn.date.toISOString(),
      qty: txn.qty,
      amount: txn.amount,
      paymentMode: txn.paymentMode || "CASH",
    })),
    ...sales60d.slice(0, 15).map((sale) => ({
      id: `com-${sale.id}`,
      kind: "COMMERCIAL" as const,
      title: sale.customer?.name || "Commercial Customer",
      subtitle: sale.product?.name || sale.productName || "Commercial Cylinder",
      date: sale.date.toISOString(),
      qty: sale.qty,
      amount: sale.amount,
      paymentMode: sale.udhariNew > 0 ? "UDHARI" : "PAID",
    })),
  ]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 20);

  const officeStockUnits = stockSummary
    ? stockSummary.products.reduce((s, p) => s + p.officeStock, 0)
    : 0;

  const data: StaffDashboardData = {
    staffName: session.name,
    agency,
    todayDisplay: formatTzDateDisplay(new Date(), tz),
    lastSyncedTime: formatTzTimeDisplay(new Date(), tz),
    permissions: { hasTxn, hasCustomers, hasGst, hasInventory },
    windows,
    trend30d: trendKeys30.map((k) => trendMap.get(k)!),
    productMix: {
      today: wToday.products,
      "7d": w7.products,
      "30d": w30.products,
    },
    kpis: {
      activeCustomersCount,
      gstInvoicesToday,
      officeStockUnits,
    },
    recentEntries,
    labels: {
      hello: t("hello"),
      totalToday: t("totalToday"),
      allTransactions: t("allTransactions"),
      transactionsCount: t("transactionsCount"),
      combinedToday: t("combinedToday"),
      open: t("open"),
      modules: {
        officeTransactions: tNav("office_transactions"),
        commercialSales: tNav("commercial_sales"),
        creditLedger: tNav("credit_ledger"),
        gstInvoicing: tNav("gst_invoicing"),
        inventory: tNav("inventory"),
      },
    },
  };

  return <StaffDashboardClient data={data} />;
}
