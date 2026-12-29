import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { getAgencyTodayRange, getDaysUntilRenewal, ROLE_LABELS } from "@/lib/utils";
import { getTranslations } from "next-intl/server";
import { checkPermission } from "@/lib/rbac";
import { getAgencyLiveStockSummary } from "@/lib/stock-accounting";
import { resolveDeliveryPayment } from "@/lib/daily-closing-helpers";
import {
  calcDeltaPct,
  formatTrendLabel,
  formatTzDateDisplay,
  formatTzTimeDisplay,
  getDashboardAgencyMeta,
  toTzDateKey,
} from "@/lib/server/dashboard-agency";
import {
  ManagerDashboardClient,
  type ManagerDashboardData,
  type ManagerFleetRow,
  type ManagerTrendPoint,
  type ManagerWindowKey,
  type ManagerWindowMetrics,
} from "@/components/manager/ManagerDashboardClient";

export const dynamic = "force-dynamic";

export default async function ManagerDashboard() {
  const session = await getSession();
  if (!session || session.role !== "MANAGER" || !session.agencyId) redirect("/login");
  const agencyId = session.agencyId;

  const t = await getTranslations("manager");
  const tDash = await getTranslations("dashboard");
  const tNav = await getTranslations("nav");

  const [agency, hasApprovals, hasInventory, hasGodown, hasTxn, hasCustomers, hasExpenses] =
    await Promise.all([
      getDashboardAgencyMeta(prisma, agencyId),
      checkPermission(session.userId, "approvals", "read"),
      checkPermission(session.userId, "inventory", "read"),
      checkPermission(session.userId, "godown", "read"),
      checkPermission(session.userId, "transactions", "read"),
      checkPermission(session.userId, "customers", "read"),
      checkPermission(session.userId, "expenses", "read"),
    ]);

  const tz = agency.timezone || "Asia/Kolkata";
  const { todayStart, todayEnd } = getAgencyTodayRange(tz);
  const todayKey = toTzDateKey(new Date(), tz);
  const sixtyDaysAgoStart = new Date(todayStart.getTime() - 59 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgoStart = new Date(todayStart.getTime() - 29 * 24 * 60 * 60 * 1000);

  const [
    activeUsers,
    todayAttendance,
    todayApprovedLeaves,
    recentSummaries,
    pendingSummariesCount,
    pendingLoads,
    pendingLoadsCount,
    pendingLeaves,
    pendingLeavesCount,
    pendingSalaries,
    pendingSalariesCount,
    pendingExpenses,
    pendingExpensesCount,
    deliveries60d,
    commercialSales60d,
    officeTxns60d,
    expenses60d,
    liveStockSummary,
    assets,
    vehicles,
    tripLogs30d,
    latestClosing,
    commercialLedgerSums,
  ] = await Promise.all([
    prisma.user.findMany({
      where: { isActive: true, agencyId, role: { notIn: ["ADMIN", "SYSTEM_ADMIN"] } },
      select: { id: true, name: true },
    }),
    prisma.attendance.findMany({
      where: { agencyId, date: { gte: todayStart, lte: todayEnd } },
      select: { employeeId: true, status: true },
    }),
    prisma.leaveRequest.findMany({
      where: {
        agencyId,
        status: "APPROVED",
        startDate: { lte: todayEnd },
        endDate: { gte: todayStart },
      },
      select: { employeeId: true },
    }),
    hasApprovals
      ? prisma.dailySummary.findMany({
          take: 10,
          orderBy: { createdAt: "desc" },
          where: { agencyId },
          include: { submittedBy: { select: { name: true, role: true } } },
        })
      : Promise.resolve([]),
    hasApprovals
      ? prisma.dailySummary.count({ where: { status: "PENDING", agencyId } })
      : Promise.resolve(0),
    hasApprovals
      ? prisma.deliveryCountRequest.findMany({
          where: { agencyId, status: "PENDING" },
          take: 8,
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            date: true,
            totalRequested: true,
            status: true,
            requestedBy: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
    hasApprovals
      ? prisma.deliveryCountRequest.count({ where: { agencyId, status: "PENDING" } })
      : Promise.resolve(0),
    hasApprovals
      ? prisma.leaveRequest.findMany({
          where: { agencyId, status: "PENDING" },
          take: 5,
          orderBy: { createdAt: "desc" },
          include: { employee: { select: { name: true } } },
        })
      : Promise.resolve([]),
    hasApprovals
      ? prisma.leaveRequest.count({ where: { agencyId, status: "PENDING" } })
      : Promise.resolve(0),
    hasApprovals
      ? prisma.salaryPaymentRequest.findMany({
          where: { agencyId, status: "PENDING" },
          take: 5,
          orderBy: { createdAt: "desc" },
          include: { employee: { select: { name: true } } },
        })
      : Promise.resolve([]),
    hasApprovals
      ? prisma.salaryPaymentRequest.count({ where: { agencyId, status: "PENDING" } })
      : Promise.resolve(0),
    hasApprovals
      ? prisma.employeeExpense.findMany({
          where: { agencyId, status: "PENDING" },
          take: 5,
          orderBy: { createdAt: "desc" },
          include: { submittedBy: { select: { name: true } } },
        })
      : Promise.resolve([]),
    hasApprovals
      ? prisma.employeeExpense.count({ where: { agencyId, status: "PENDING" } })
      : Promise.resolve(0),
    prisma.deliveryRecord.findMany({
      where: { agencyId, date: { gte: sixtyDaysAgoStart, lte: todayEnd } },
      select: {
        date: true,
        deliveredQty: true,
        cashCollected: true,
        creditAmount: true,
        paymentMode: true,
        partialCollectionMode: true,
        notes: true,
        productName: true,
        product: { select: { name: true } },
      },
    }),
    prisma.commercialSale.findMany({
      where: { agencyId, date: { gte: sixtyDaysAgoStart, lte: todayEnd } },
      select: {
        date: true,
        qty: true,
        amount: true,
        cashCollected: true,
        udhariNew: true,
        productName: true,
        product: { select: { name: true } },
      },
    }),
    prisma.officeTransaction.findMany({
      where: { agencyId, date: { gte: sixtyDaysAgoStart, lte: todayEnd } },
      select: {
        date: true,
        qty: true,
        amount: true,
        paymentMode: true,
        productName: true,
        product: { select: { name: true } },
      },
    }),
    prisma.expense.findMany({
      where: { agencyId, date: { gte: sixtyDaysAgoStart, lte: todayEnd } },
      select: {
        date: true,
        amount: true,
        category: true,
        expenseCategory: { select: { name: true } },
      },
    }),
    getAgencyLiveStockSummary(agencyId, todayEnd),
    prisma.vehicleAgencyAsset.findMany({
      where: { isActive: true, agencyId },
      select: { id: true, name: true, nextRenewalDate: true },
    }),
    prisma.deliveryVehicle.findMany({
      where: { agencyId },
      include: { assignedTo: { select: { name: true } } },
      orderBy: { vehicleNo: "asc" },
    }),
    prisma.vehicleTripLog.findMany({
      where: { agencyId, isDeleted: false, date: { gte: thirtyDaysAgoStart, lte: todayEnd } },
      select: {
        vehicleId: true,
        date: true,
        cylindersLoaded: true,
        cylindersDelivered: true,
        tripStatus: true,
      },
    }),
    prisma.dailyClosing.findFirst({
      where: { agencyId },
      orderBy: { date: "desc" },
      select: { date: true, totalCollection: true, shortageAmount: true, status: true },
    }),
    prisma.creditLedgerEntry.groupBy({
      by: ["type"],
      where: { agencyId, customer: { type: "COMMERCIAL" } },
      _sum: { amount: true },
    }),
  ]);

  const trendKeys30: string[] = [];
  const trendMap = new Map<string, ManagerTrendPoint>();
  for (let i = 29; i >= 0; i--) {
    const dk = toTzDateKey(new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000), tz);
    trendKeys30.push(dk);
    trendMap.set(dk, {
      dateKey: dk,
      label: formatTrendLabel(dk),
      revenue: 0,
      expenses: 0,
      cylinders: 0,
    });
  }

  const computeWindow = (days: number, offsetDays: number) => {
    const allowedKeys = new Set<string>();
    for (let i = offsetDays; i < offsetDays + days; i++) {
      allowedKeys.add(toTzDateKey(new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000), tz));
    }

    let cash = 0;
    let online = 0;
    let credit = 0;
    let expenses = 0;
    let fieldQty = 0;
    let commQty = 0;
    let officeQty = 0;
    const prodMap = new Map<string, { name: string; qty: number; revenue: number }>();
    const expCatMap = new Map<string, number>();

    const addProd = (name: string, qty: number, rev: number) => {
      const prev = prodMap.get(name) ?? { name, qty: 0, revenue: 0 };
      prev.qty += qty;
      prev.revenue += rev;
      prodMap.set(name, prev);
    };

    for (const d of deliveries60d) {
      const dk = toTzDateKey(new Date(d.date), tz);
      if (!allowedKeys.has(dk)) continue;
      const resolved = resolveDeliveryPayment(d);
      cash += resolved.cashVal;
      online += resolved.onlineVal;
      credit += resolved.creditVal;
      fieldQty += d.deliveredQty;
      addProd(
        d.product?.name || d.productName || "Cylinder",
        d.deliveredQty,
        resolved.cashVal + resolved.onlineVal + resolved.creditVal
      );
    }

    for (const s of commercialSales60d) {
      const dk = toTzDateKey(new Date(s.date), tz);
      if (!allowedKeys.has(dk)) continue;
      cash += s.cashCollected;
      credit += s.udhariNew;
      commQty += s.qty;
      addProd(s.product?.name || s.productName || "Commercial", s.qty, s.amount);
    }

    for (const o of officeTxns60d) {
      const dk = toTzDateKey(new Date(o.date), tz);
      if (!allowedKeys.has(dk)) continue;
      const mode = (o.paymentMode || "CASH").toUpperCase();
      if (mode === "CASH") cash += o.amount;
      else if (mode === "CREDIT") credit += o.amount;
      else online += o.amount;
      officeQty += o.qty;
      addProd(o.product?.name || o.productName || "Office", o.qty, o.amount);
    }

    for (const e of expenses60d) {
      const dk = toTzDateKey(new Date(e.date), tz);
      if (!allowedKeys.has(dk)) continue;
      expenses += e.amount;
      const cname = e.expenseCategory?.name || e.category || "General";
      expCatMap.set(cname, (expCatMap.get(cname) ?? 0) + e.amount);
    }

    const totalSales = cash + online + credit;
    const totalCylinders = fieldQty + commQty + officeQty;
    const products = Array.from(prodMap.values()).sort((a, b) => b.qty - a.qty).slice(0, 6);
    const expenseCategories = Array.from(expCatMap.entries())
      .map(([category, amount]) => ({
        category,
        amount,
        sharePct: expenses > 0 ? Math.round((amount / expenses) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);

    return {
      metrics: {
        totalSales,
        cash,
        online,
        credit,
        expenses,
        fieldQty,
        commQty,
        officeQty,
        totalCylinders,
        salesDeltaPct: null as number | null,
        cylindersDeltaPct: null as number | null,
      },
      products,
      expenseCategories,
    };
  };

  for (const d of deliveries60d) {
    const pt = trendMap.get(toTzDateKey(new Date(d.date), tz));
    if (!pt) continue;
    const r = resolveDeliveryPayment(d);
    pt.revenue += r.cashVal + r.onlineVal + r.creditVal;
    pt.cylinders += d.deliveredQty;
  }
  for (const s of commercialSales60d) {
    const pt = trendMap.get(toTzDateKey(new Date(s.date), tz));
    if (!pt) continue;
    pt.revenue += s.amount;
    pt.cylinders += s.qty;
  }
  for (const o of officeTxns60d) {
    const pt = trendMap.get(toTzDateKey(new Date(o.date), tz));
    if (!pt) continue;
    pt.revenue += o.amount;
    pt.cylinders += o.qty;
  }
  for (const e of expenses60d) {
    const pt = trendMap.get(toTzDateKey(new Date(e.date), tz));
    if (pt) pt.expenses += e.amount;
  }

  const wToday = computeWindow(1, 0);
  const wYest = computeWindow(1, 1);
  wToday.metrics.salesDeltaPct = calcDeltaPct(wToday.metrics.totalSales, wYest.metrics.totalSales);
  wToday.metrics.cylindersDeltaPct = calcDeltaPct(wToday.metrics.totalCylinders, wYest.metrics.totalCylinders);

  const w7 = computeWindow(7, 0);
  const w7Prev = computeWindow(7, 7);
  w7.metrics.salesDeltaPct = calcDeltaPct(w7.metrics.totalSales, w7Prev.metrics.totalSales);
  w7.metrics.cylindersDeltaPct = calcDeltaPct(w7.metrics.totalCylinders, w7Prev.metrics.totalCylinders);

  const w30 = computeWindow(30, 0);
  const w30Prev = computeWindow(30, 30);
  w30.metrics.salesDeltaPct = calcDeltaPct(w30.metrics.totalSales, w30Prev.metrics.totalSales);
  w30.metrics.cylindersDeltaPct = calcDeltaPct(w30.metrics.totalCylinders, w30Prev.metrics.totalCylinders);

  const windows: Record<ManagerWindowKey, ManagerWindowMetrics> = {
    today: wToday.metrics,
    "7d": w7.metrics,
    "30d": w30.metrics,
  };

  // Attendance breakdown
  const presentSet = new Set(todayAttendance.filter((a) => a.status === "PRESENT" || a.status === "HALF_DAY").map((a) => a.employeeId));
  const leaveSet = new Set(todayApprovedLeaves.map((l) => l.employeeId));
  const missingNames = activeUsers
    .filter((u) => !presentSet.has(u.id) && !leaveSet.has(u.id))
    .map((u) => u.name);

  // Fleet utilization per window
  const computeFleet = (days: number) => {
    const allowed = new Set<string>();
    for (let i = 0; i < days; i++) {
      allowed.add(toTzDateKey(new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000), tz));
    }
    const perVehicle = new Map<string, { loaded: number; delivered: number; count: number }>();
    for (const tr of tripLogs30d) {
      if (!allowed.has(toTzDateKey(new Date(tr.date), tz))) continue;
      const prev = perVehicle.get(tr.vehicleId) ?? { loaded: 0, delivered: 0, count: 0 };
      prev.loaded += tr.cylindersLoaded || 0;
      prev.delivered += tr.cylindersDelivered || 0;
      prev.count += 1;
      perVehicle.set(tr.vehicleId, prev);
    }
    let totalLoaded = 0;
    let totalDelivered = 0;
    const rows: ManagerFleetRow[] = vehicles.map((v) => {
      const agg = perVehicle.get(v.id) ?? { loaded: 0, delivered: 0, count: 0 };
      totalLoaded += agg.loaded;
      totalDelivered += agg.delivered;
      const pct = agg.loaded > 0 ? Math.min(100, Math.round((agg.delivered / agg.loaded) * 100)) : 0;
      return {
        id: v.id,
        vehicleNo: v.vehicleNo,
        vehicleName: v.vehicleName,
        driverName: v.assignedTo?.name || "Unassigned",
        loadedCount: agg.loaded,
        deliveredCount: agg.delivered,
        tripCount: agg.count,
        completionPct: pct,
      };
    });
    return {
      activeVehicles: vehicles.filter((v) => v.status === "ACTIVE").length,
      totalVehicles: vehicles.length,
      totalLoaded,
      totalDelivered,
      vehicles: rows,
    };
  };

  const todayCount = recentSummaries.filter(
    (s) => toTzDateKey(new Date(s.createdAt), tz) === todayKey
  ).length;
  const approvedToday = recentSummaries.filter(
    (s) => s.status === "APPROVED" && toTzDateKey(new Date(s.createdAt), tz) === todayKey
  ).length;

  const claims: ManagerDashboardData["claims"] = [
    ...pendingLeaves.map((l) => ({
      id: l.id,
      kind: "LEAVE" as const,
      employeeName: l.employee.name,
      title: `${l.leaveType} Leave (${l.totalDays}d)`,
      meta: formatTzDateDisplay(new Date(l.startDate), tz),
      status: l.status,
      href: "/manager/approvals?tab=leave",
    })),
    ...pendingSalaries.map((s) => ({
      id: s.id,
      kind: "SALARY" as const,
      employeeName: s.employee.name,
      title: `Salary ${s.type} • ₹${Math.round(s.amount).toLocaleString("en-IN")}`,
      meta: `${s.month}/${s.year}`,
      status: s.status,
      href: "/manager/approvals?tab=salary",
    })),
    ...pendingExpenses.map((ex) => ({
      id: ex.id,
      kind: "EXPENSE" as const,
      employeeName: ex.submittedBy.name,
      title: `${ex.categoryLabel} • ₹${Math.round(ex.amount).toLocaleString("en-IN")}`,
      meta: formatTzDateDisplay(new Date(ex.expenseDate), tz),
      status: ex.status,
      href: "/manager/approvals?tab=expenses",
    })),
  ];

  const stockItems = liveStockSummary.products.map((p) => {
    const min = p.minStock ?? 0;
    return {
      productId: p.productId,
      productName: p.productName,
      isCylinder: p.isCylinder,
      godownFilled: p.godownFilled,
      godownEmpty: p.godownEmpty,
      officeStock: p.officeStock,
      totalFilled: p.totalFilled,
      unitCost: p.unitCost,
      saleRate: p.saleRate,
      isLowStock: min > 0 && p.totalFilled <= min,
    };
  });
  const lowStockCount = stockItems.filter((i) => i.isLowStock).length;

  const renewalAlerts = assets
    .filter((a): a is typeof a & { nextRenewalDate: Date } => a.nextRenewalDate != null)
    .map((a) => ({
      id: a.id,
      name: a.name,
      daysLeft: getDaysUntilRenewal(a.nextRenewalDate),
    }))
    .filter((a) => a.daysLeft <= 15);

  const debitSum = commercialLedgerSums.find((g) => g.type === "DEBIT")?._sum.amount ?? 0;
  const creditSum = commercialLedgerSums.find((g) => g.type === "CREDIT")?._sum.amount ?? 0;
  const commercialReceivables = Math.max(0, debitSum - creditSum);

  const pendingClaimsCount = pendingLeavesCount + pendingSalariesCount + pendingExpensesCount;
  const totalPendingAll = pendingSummariesCount + pendingLoadsCount + pendingClaimsCount;

  const data: ManagerDashboardData = {
    managerName: session.name,
    agency,
    todayDisplay: formatTzDateDisplay(new Date(), tz),
    lastSyncedTime: formatTzTimeDisplay(new Date(), tz),
    permissions: {
      hasApprovals,
      hasInventory,
      hasGodown,
      hasTxn,
      hasCustomers,
      hasExpenses,
    },
    kpis: {
      pendingSummariesCount,
      pendingLoadsCount,
      pendingClaimsCount,
      totalPendingAll,
      totalStaff: activeUsers.length,
      todaySubmissionsCount: todayCount,
      approvedTodayCount: approvedToday,
      lowStockCount,
      renewalAlertsCount: renewalAlerts.length,
      commercialReceivables,
    },
    windows,
    trend30d: trendKeys30.map((k) => trendMap.get(k)!),
    productMix: {
      today: wToday.products,
      "7d": w7.products,
      "30d": w30.products,
    },
    expenseCategories: {
      today: wToday.expenseCategories,
      "7d": w7.expenseCategories,
      "30d": w30.expenseCategories,
    },
    attendance: {
      total: activeUsers.length,
      present: presentSet.size,
      onLeave: leaveSet.size,
      absent: Math.max(0, activeUsers.length - presentSet.size - leaveSet.size),
      missing: missingNames,
    },
    fleet: {
      today: computeFleet(1),
      "7d": computeFleet(7),
      "30d": computeFleet(30),
    },
    stock: {
      items: stockItems,
      totalGodownFilled: stockItems.reduce((s, i) => s + i.godownFilled, 0),
      totalGodownEmpty: stockItems.reduce((s, i) => s + i.godownEmpty, 0),
      totalOfficeStock: stockItems.reduce((s, i) => s + i.officeStock, 0),
      lowStockCount,
    },
    latestClosing: latestClosing
      ? {
          date: latestClosing.date.toISOString(),
          totalCollection: latestClosing.totalCollection,
          shortageAmount: latestClosing.shortageAmount,
          status: latestClosing.status,
        }
      : null,
    summaries: recentSummaries.map((s) => ({
      id: s.id,
      date: new Date(s.date).toISOString(),
      status: s.status,
      submittedByName: s.submittedBy.name,
      submittedByRoleLabel: ROLE_LABELS[s.submittedBy.role] || s.submittedBy.role,
    })),
    loads: pendingLoads.map((l) => ({
      id: l.id,
      date: new Date(l.date).toISOString(),
      requestedByName: l.requestedBy.name,
      totalRequested: l.totalRequested,
      status: l.status,
    })),
    claims,
    renewalAlerts,
    labels: {
      welcome: tDash("welcome"),
      reviewApprovals: tDash("reviewApprovals"),
      recentSubmissions: tDash("recentSubmissions"),
      noSubmissions: t("noSubmissions"),
      pendingLabel: t("pending"),
      teamMembers: t("teamMembers"),
      todaySubmissions: t("todaySubmissions"),
      approvedToday: t("approvedToday"),
      modules: {
        approvals: tDash("reviewApprovals"),
        inventory: tNav("inventory"),
        godown: tNav("godown"),
        commercialSales: tNav("commercial_sales"),
        creditLedger: tNav("credit_ledger"),
        expenses: tNav("expenses"),
      },
    },
  };

  return <ManagerDashboardClient data={data} />;
}
