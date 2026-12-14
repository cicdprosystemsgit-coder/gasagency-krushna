import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { authorize } from "@/lib/server/guard";
import {
  formatDate,
  getAgencyTodayRange,
  getDaysUntilRenewal,
  getRenewalStatus,
} from "@/lib/utils";
import { getAgencyLiveStockSummary } from "@/lib/stock-accounting";
import { resolveDeliveryPayment } from "@/lib/daily-closing-helpers";
import {
  AdminDashboardClient,
  type AdminDashboardData,
  type AttendanceStaffRow,
  type CylinderClosingWindowSummary,
  type DailyTrendPoint,
  type ExpenseCategoriesByWindow,
  type FleetWindowSummary,
  type PendingClaimRow,
  type PlantArrivalRow,
  type ProductSalesWindowMap,
  type RenewalAlertItem,
  type TimeWindowKey,
  type WorkflowWindowCounts,
} from "@/components/admin/AdminDashboardClient";
import type { PriorityTaskDTO } from "@/app/actions/priority-tasks";

export const dynamic = "force-dynamic";

function toTzDateKey(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const y = parts.find((p) => p.type === "year")?.value ?? "1970";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

function formatTrendLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });
}

function formatTzDateDisplay(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

function formatTzTimeDisplay(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(date);
}

function formatTzTimeShort(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

function getTzHourMinute(date: Date, timeZone: string): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0") % 24;
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return { hour, minute };
}

function calcDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 100);
}

export default async function AdminDashboard() {
  const auth = await authorize({ roles: ["ADMIN"] });
  if (!auth.ok || !auth.ctx.agencyId) {
    redirect("/login");
  }
  const { agencyId, name: adminName, db } = auth.ctx;
  const t = await getTranslations();

  const agency = await db.agency.findUnique({
    where: { id: agencyId },
    select: {
      name: true,
      oilCompany: true,
      distributorCode: true,
      city: true,
      state: true,
      subscriptionPlan: true,
      timezone: true,
      maxUsers: true,
      themeColor: true,
      enabledFeatures: true,
    },
  });

  const tz = agency?.timezone || "Asia/Kolkata";
  const { todayStart, todayEnd } = getAgencyTodayRange(tz);
  const todayKey = toTzDateKey(new Date(), tz);

  // 60-day window gives current 30d + prior 30d for accurate delta comparisons
  const sixtyDaysAgoStart = new Date(todayStart.getTime() - 59 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgoStart = new Date(todayStart.getTime() - 29 * 24 * 60 * 60 * 1000);
  const monthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1);
  const attendance7dStart = new Date(todayStart.getTime() - 6 * 24 * 60 * 60 * 1000);
  const sevenDaysKey = toTzDateKey(attendance7dStart, tz);
  const thirtyDaysKey = toTzDateKey(thirtyDaysAgoStart, tz);
  const tzMonthNum = Number(todayKey.slice(5, 7));
  const tzYearNum = Number(todayKey.slice(0, 4));

  const [
    totalStaff,
    deliveryBoysCount,
    activeCustomersCount,
    activeStaffList,
    deliveries60d,
    commercialSales60d,
    officeTxns60d,
    expenses60d,
    liveStockSummary,
    assets,
    deliveryVehicles,
    trips30d,
    recentSummaries,
    pendingSummariesCount,
    pendingLoads,
    pendingLoadsCount,
    pendingSalaries,
    pendingSalariesCount,
    pendingLeaves,
    pendingLeavesCount,
    pendingEmployeeExpenses,
    pendingEmployeeExpensesCount,
    pendingGodownEntriesCount,
    pendingGodownDayEndCount,
    pendingCashierReportsCount,
    latestClosing,
    agencyAccounts,
    creditAgg,
    openComplaintsCount,
    recentOpenComplaints,
    attendance7dRecords,
    defaultWorkShift,
    pendingRegularizations,
    pendingRegularizationsCount,
    monthDeliveryTargets,
    cylinderClosings30d,
    pendingSecurityRequestsCount,
    pendingCheques,
    bouncedChequesCount,
    oilCompanyLedgerSum,
    creditByCustomerType,
    recentGodownRecords,
    directPlantInventoryReceipts,
    priorityTasksRaw,
    pendingSummaryDates,
    pendingLoadDates,
    pendingRegularizationDates,
    pendingGodownDayEndKeys,
    pendingCashierReportKeys,
  ] = await Promise.all([
    db.user.count({ where: { isActive: true, agencyId, role: { not: "SYSTEM_ADMIN" } } }),
    db.user.count({ where: { isActive: true, agencyId, role: "DELIVERY_BOY" } }),
    db.customer.count({ where: { agencyId, isActive: true, isDeleted: false } }),
    db.user.findMany({
      where: { isActive: true, agencyId, role: { not: "SYSTEM_ADMIN" } },
      select: { id: true, name: true, role: true },
      orderBy: { name: "asc" },
    }),
    db.deliveryRecord.findMany({
      where: { agencyId, date: { gte: sixtyDaysAgoStart, lte: todayEnd } },
      select: {
        id: true,
        date: true,
        deliveredById: true,
        productId: true,
        productName: true,
        deliveredQty: true,
        pendingQty: true,
        cashCollected: true,
        creditAmount: true,
        pendingAmount: true,
        paymentMode: true,
        partialCollectionMode: true,
        notes: true,
        customer: { select: { type: true } },
        product: { select: { name: true } },
      },
    }),
    db.commercialSale.findMany({
      where: { agencyId, date: { gte: sixtyDaysAgoStart, lte: todayEnd } },
      select: {
        id: true,
        date: true,
        productId: true,
        productName: true,
        qty: true,
        amount: true,
        cashCollected: true,
        udhariNew: true,
        product: { select: { name: true } },
      },
    }),
    db.officeTransaction.findMany({
      where: { agencyId, date: { gte: sixtyDaysAgoStart, lte: todayEnd } },
      select: {
        id: true,
        date: true,
        inventoryId: true,
        productName: true,
        qty: true,
        amount: true,
        paymentMode: true,
        product: { select: { name: true } },
      },
    }),
    db.expense.findMany({
      where: { agencyId, date: { gte: sixtyDaysAgoStart, lte: todayEnd } },
      select: {
        date: true,
        amount: true,
        category: true,
        expenseCategory: { select: { name: true } },
      },
    }),
    getAgencyLiveStockSummary(agencyId, todayEnd),
    db.vehicleAgencyAsset.findMany({
      where: { isActive: true, agencyId },
      select: { id: true, name: true, assetType: true, nextRenewalDate: true },
    }),
    db.deliveryVehicle.findMany({
      where: { agencyId },
      include: { assignedTo: { select: { name: true } } },
      orderBy: { vehicleNo: "asc" },
    }),
    db.vehicleTripLog.findMany({
      where: { agencyId, isDeleted: false, date: { gte: thirtyDaysAgoStart, lte: todayEnd } },
      include: {
        vehicle: {
          select: {
            id: true,
            vehicleNo: true,
            vehicleName: true,
            assignedTo: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.dailySummary.findMany({
      take: 8,
      orderBy: { createdAt: "desc" },
      where: { agencyId },
      include: {
        submittedBy: { select: { name: true, role: true } },
        approvedByManager: { select: { name: true } },
      },
    }),
    db.dailySummary.count({ where: { agencyId, status: "PENDING" } }),
    db.deliveryCountRequest.findMany({
      where: { agencyId, status: "PENDING" },
      take: 6,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        date: true,
        totalRequested: true,
        status: true,
        notes: true,
        items: true,
        requestedBy: { select: { name: true } },
      },
    }),
    db.deliveryCountRequest.count({ where: { agencyId, status: "PENDING" } }),
    db.salaryPaymentRequest.findMany({
      where: { agencyId, status: { in: ["PENDING", "MANAGER_APPROVED"] } },
      take: 4,
      orderBy: { createdAt: "desc" },
      include: { employee: { select: { name: true } } },
    }),
    db.salaryPaymentRequest.count({
      where: { agencyId, status: { in: ["PENDING", "MANAGER_APPROVED"] } },
    }),
    db.leaveRequest.findMany({
      where: { agencyId, status: "PENDING" },
      take: 4,
      orderBy: { createdAt: "desc" },
      include: { employee: { select: { name: true } } },
    }),
    db.leaveRequest.count({ where: { agencyId, status: "PENDING" } }),
    db.employeeExpense.findMany({
      where: { agencyId, status: { in: ["PENDING", "MANAGER_APPROVED"] } },
      take: 4,
      orderBy: { createdAt: "desc" },
      include: { submittedBy: { select: { name: true } } },
    }),
    db.employeeExpense.count({
      where: { agencyId, status: { in: ["PENDING", "MANAGER_APPROVED"] } },
    }),
    db.godownRecord.count({ where: { agencyId, isDeleted: false, status: "PENDING" } }),
    db.godownDayEndReport.count({
      where: { agencyId, status: { in: ["PENDING", "MANAGER_VERIFIED"] } },
    }),
    db.cashierVerificationReport.count({
      where: { agencyId, status: { in: ["SUBMITTED", "MANAGER_ACKNOWLEDGED"] } },
    }),
    db.dailyClosing.findFirst({
      where: { agencyId },
      orderBy: { date: "desc" },
      select: {
        id: true,
        date: true,
        totalCollection: true,
        totalCashCollected: true,
        totalOnlinePayment: true,
        totalUdhari: true,
        cashOnHand: true,
        shortageAmount: true,
        excessAmount: true,
        status: true,
        cashierStatus: true,
      },
    }),
    db.personalAccount.findMany({
      where: { agencyId, isActive: true, isAgencyAccount: true },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        accountType: true,
        bankName: true,
        currentBalance: true,
      },
    }),
    db.creditLedgerEntry.groupBy({
      by: ["type"],
      where: { agencyId, customer: { type: "COMMERCIAL" } },
      _sum: { amount: true },
    }),
    db.customerComplaint.count({
      where: { agencyId, status: { in: ["OPEN", "IN_PROGRESS"] } },
    }),
    db.customerComplaint.findMany({
      where: { agencyId, status: { in: ["OPEN", "IN_PROGRESS"] } },
      take: 3,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        category: true,
        status: true,
        createdAt: true,
        customer: { select: { name: true } },
      },
    }),
    db.attendance.findMany({
      where: { agencyId, date: { gte: attendance7dStart, lte: todayEnd } },
      select: {
        id: true,
        employeeId: true,
        date: true,
        punchIn: true,
        punchOut: true,
        status: true,
        punchInLat: true,
        punchInLng: true,
      },
    }),
    db.workShift.findFirst({
      where: { agencyId },
      orderBy: { isDefault: "desc" },
      select: { name: true, startTime: true, endTime: true, gracePeriod: true },
    }),
    db.attendanceRegularization.findMany({
      where: { agencyId, status: "PENDING" },
      take: 5,
      orderBy: { createdAt: "desc" },
      include: { employee: { select: { name: true, role: true } } },
    }),
    db.attendanceRegularization.count({
      where: { agencyId, status: "PENDING" },
    }),
    db.deliveryTarget.findMany({
      where: { agencyId, month: tzMonthNum, year: tzYearNum },
      include: { employee: { select: { id: true, name: true } } },
      orderBy: { targetQty: "desc" },
    }),
    db.cylinderClosing.findMany({
      where: { agencyId, date: { gte: thirtyDaysAgoStart, lte: todayEnd } },
      select: {
        id: true,
        date: true,
        dateKey: true,
        status: true,
        filledVariance: true,
        emptyVariance: true,
        totalDamaged: true,
      },
    }),
    db.securityChangeRequest.count({
      where: { agencyId, status: "PENDING" },
    }),
    db.chequeRegister.findMany({
      where: { agencyId, status: { in: ["PENDING", "PRESENTED"] } },
      select: { amount: true },
    }),
    db.chequeRegister.count({
      where: { agencyId, status: "BOUNCED" },
    }),
    db.oilCompanyLedger.aggregate({
      where: { agencyId },
      _sum: { amount: true },
    }),
    db.creditLedgerEntry.groupBy({
      by: ["customerId", "type"],
      where: { agencyId, customer: { type: "COMMERCIAL" } },
      _sum: { amount: true },
    }),
    db.godownRecord.findMany({
      where: { agencyId, isDeleted: false },
      take: 25,
      orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        vehicleNo: true,
        entryDate: true,
        createdAt: true,
        filledCylindersReceived: true,
        emptyCylindersReturned: true,
        status: true,
        ervNo: true,
      },
    }),
    db.godownInventory.findMany({
      where: { agencyId, moveType: "RECEIVED", godownRecordId: null },
      take: 25,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        date: true,
        createdAt: true,
        qty: true,
        stockType: true,
        productName: true,
        batchNo: true,
        invoiceNo: true,
        product: { select: { name: true } },
      },
    }),
    db.priorityTask.findMany({
      where: { agencyId },
      orderBy: [{ status: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
      take: 40,
      include: { createdBy: { select: { name: true } } },
    }),
    db.dailySummary.findMany({
      where: { agencyId, status: "PENDING" },
      select: { date: true },
    }),
    db.deliveryCountRequest.findMany({
      where: { agencyId, status: "PENDING" },
      select: { date: true },
    }),
    db.attendanceRegularization.findMany({
      where: { agencyId, status: "PENDING" },
      select: { date: true },
    }),
    db.godownDayEndReport.findMany({
      where: { agencyId, status: { in: ["PENDING", "MANAGER_VERIFIED"] } },
      select: { dateKey: true },
    }),
    db.cashierVerificationReport.findMany({
      where: { agencyId, status: { in: ["SUBMITTED", "MANAGER_ACKNOWLEDGED"] } },
      select: { dateKey: true },
    }),
  ]);

  // ── Build 60-day daily ledger map in agency timezone ───────────────────────
  const dayKeys60: string[] = [];
  const dailyMap = new Map<
    string,
    DailyTrendPoint & { cash: number; online: number; credit: number; fieldQty: number; commQty: number; officeQty: number; pendingQty: number }
  >();

  for (let i = 59; i >= 0; i--) {
    const dt = new Date(todayStart.getTime() + 12 * 60 * 60 * 1000 - i * 24 * 60 * 60 * 1000);
    const key = toTzDateKey(dt, tz);
    dayKeys60.push(key);
    dailyMap.set(key, {
      dateKey: key,
      label: formatTrendLabel(key),
      domesticRevenue: 0,
      commercialRevenue: 0,
      officeRevenue: 0,
      totalRevenue: 0,
      expenses: 0,
      cylindersDelivered: 0,
      cash: 0,
      online: 0,
      credit: 0,
      fieldQty: 0,
      commQty: 0,
      officeQty: 0,
      pendingQty: 0,
    });
  }

  const todayKeySet = new Set([todayKey]);
  const last7KeysSet = new Set(dayKeys60.slice(-7));
  const prev7KeysSet = new Set(dayKeys60.slice(-14, -7));
  const last30KeysSet = new Set(dayKeys60.slice(-30));
  const prev30KeysSet = new Set(dayKeys60.slice(0, 30));
  const yesterdayKey = dayKeys60[dayKeys60.length - 2] ?? todayKey;

  const productSalesAcc: Record<"today" | "7d" | "30d", Map<string, { name: string; qty: number; revenue: number }>> = {
    today: new Map(),
    "7d": new Map(),
    "30d": new Map(),
  };

  function addProductSale(key: string, name: string, qty: number, rev: number) {
    const addToBucket = (bucket: Map<string, { name: string; qty: number; revenue: number }>) => {
      const prev = bucket.get(name) ?? { name, qty: 0, revenue: 0 };
      prev.qty += qty;
      prev.revenue += rev;
      bucket.set(name, prev);
    };
    if (todayKeySet.has(key)) addToBucket(productSalesAcc.today);
    if (last7KeysSet.has(key)) addToBucket(productSalesAcc["7d"]);
    if (last30KeysSet.has(key)) addToBucket(productSalesAcc["30d"]);
  }

  const mtdDeliveriesByDriver = new Map<string, number>();
  const mtdKeyPrefix = todayKey.slice(0, 7);

  for (const d of deliveries60d) {
    const key = toTzDateKey(d.date, tz);
    if (key.startsWith(mtdKeyPrefix)) {
      mtdDeliveriesByDriver.set(
        d.deliveredById,
        (mtdDeliveriesByDriver.get(d.deliveredById) ?? 0) + d.deliveredQty
      );
    }
    const resolved = resolveDeliveryPayment(d);
    const rev = resolved.cashVal + resolved.onlineVal + resolved.creditVal;

    const bucket = dailyMap.get(key);
    if (bucket) {
      bucket.domesticRevenue += rev;
      bucket.totalRevenue += rev;
      bucket.cylindersDelivered += d.deliveredQty;
      bucket.cash += resolved.cashVal;
      bucket.online += resolved.onlineVal;
      bucket.credit += resolved.creditVal;
      bucket.fieldQty += d.deliveredQty;
      bucket.pendingQty += d.pendingQty;
    }

    const pName = d.product?.name || d.productName || "Cylinder";
    addProductSale(key, pName, d.deliveredQty, rev);
  }

  for (const c of commercialSales60d) {
    const key = toTzDateKey(c.date, tz);
    const bucket = dailyMap.get(key);
    if (bucket) {
      bucket.commercialRevenue += c.amount;
      bucket.totalRevenue += c.amount;
      bucket.cylindersDelivered += c.qty;
      bucket.cash += c.cashCollected;
      bucket.credit += c.udhariNew;
      bucket.commQty += c.qty;
    }

    const pName = c.product?.name || c.productName || "Commercial Cylinder";
    addProductSale(key, pName, c.qty, c.amount);
  }

  for (const o of officeTxns60d) {
    const key = toTzDateKey(o.date, tz);
    const bucket = dailyMap.get(key);
    if (bucket) {
      bucket.officeRevenue += o.amount;
      bucket.totalRevenue += o.amount;
      bucket.cylindersDelivered += o.qty;
      const mode = (o.paymentMode || "CASH").toUpperCase();
      if (mode === "CASH") bucket.cash += o.amount;
      else if (mode === "CREDIT") bucket.credit += o.amount;
      else bucket.online += o.amount;
      bucket.officeQty += o.qty;
    }

    const pName = o.product?.name || o.productName;
    if (pName) {
      addProductSale(key, pName, o.qty, o.amount);
    }
  }

  const monthKeyPrefix = toTzDateKey(monthStart, tz).slice(0, 7);
  const expenseWindowMaps: Record<"today" | "7d" | "30d", Map<string, number>> = {
    today: new Map(),
    "7d": new Map(),
    "30d": new Map(),
  };
  const expenseWindowTotals: Record<"today" | "7d" | "30d", number> = {
    today: 0,
    "7d": 0,
    "30d": 0,
  };
  let monthExpenses = 0;

  for (const exp of expenses60d) {
    const key = toTzDateKey(exp.date, tz);
    const bucket = dailyMap.get(key);
    if (bucket) {
      bucket.expenses += exp.amount;
    }
    if (key.startsWith(monthKeyPrefix)) {
      monthExpenses += exp.amount;
    }
    const catName = exp.expenseCategory?.name || exp.category || "General";
    if (todayKeySet.has(key)) {
      expenseWindowTotals.today += exp.amount;
      expenseWindowMaps.today.set(catName, (expenseWindowMaps.today.get(catName) ?? 0) + exp.amount);
    }
    if (last7KeysSet.has(key)) {
      expenseWindowTotals["7d"] += exp.amount;
      expenseWindowMaps["7d"].set(catName, (expenseWindowMaps["7d"].get(catName) ?? 0) + exp.amount);
    }
    if (last30KeysSet.has(key)) {
      expenseWindowTotals["30d"] += exp.amount;
      expenseWindowMaps["30d"].set(catName, (expenseWindowMaps["30d"].get(catName) ?? 0) + exp.amount);
    }
  }

  const toCategoryBreakdown = (map: Map<string, number>, total: number) =>
    Array.from(map.entries())
      .map(([category, amount]) => ({
        category,
        amount: Math.round(amount),
        sharePct: total > 0 ? Math.round((amount / total) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);

  const expenseCategories: ExpenseCategoriesByWindow = {
    today: toCategoryBreakdown(expenseWindowMaps.today, expenseWindowTotals.today),
    "7d": toCategoryBreakdown(expenseWindowMaps["7d"], expenseWindowTotals["7d"]),
    "30d": toCategoryBreakdown(expenseWindowMaps["30d"], expenseWindowTotals["30d"]),
  };

  function summarizeKeys(keys: Set<string>) {
    let cash = 0;
    let online = 0;
    let credit = 0;
    let totalSales = 0;
    let expenses = 0;
    let fieldQty = 0;
    let commQty = 0;
    let officeQty = 0;
    let totalCylinders = 0;
    let pendingQty = 0;

    for (const k of keys) {
      const b = dailyMap.get(k);
      if (!b) continue;
      cash += b.cash;
      online += b.online;
      credit += b.credit;
      totalSales += b.totalRevenue;
      expenses += b.expenses;
      fieldQty += b.fieldQty;
      commQty += b.commQty;
      officeQty += b.officeQty;
      totalCylinders += b.cylindersDelivered;
      pendingQty += b.pendingQty;
    }

    return {
      cash: Math.round(cash),
      online: Math.round(online),
      credit: Math.round(credit),
      totalSales: Math.round(totalSales),
      expenses: Math.round(expenses),
      fieldQty,
      commQty,
      officeQty,
      totalCylinders,
      pendingQty,
    };
  }

  const curToday = summarizeKeys(todayKeySet);
  const prevYesterday = summarizeKeys(new Set([yesterdayKey]));
  const cur7d = summarizeKeys(last7KeysSet);
  const prev7d = summarizeKeys(prev7KeysSet);
  const cur30d = summarizeKeys(last30KeysSet);
  const prev30d = summarizeKeys(prev30KeysSet);

  const trend30d: DailyTrendPoint[] = dayKeys60.slice(-30).map((k) => {
    const b = dailyMap.get(k)!;
    return {
      dateKey: b.dateKey,
      label: b.label,
      domesticRevenue: Math.round(b.domesticRevenue),
      commercialRevenue: Math.round(b.commercialRevenue),
      officeRevenue: Math.round(b.officeRevenue),
      totalRevenue: Math.round(b.totalRevenue),
      expenses: Math.round(b.expenses),
      cylindersDelivered: b.cylindersDelivered,
    };
  });

  const productSales: ProductSalesWindowMap = {
    today: Array.from(productSalesAcc.today.values())
      .map((p) => ({ ...p, revenue: Math.round(p.revenue) }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 6),
    "7d": Array.from(productSalesAcc["7d"].values())
      .map((p) => ({ ...p, revenue: Math.round(p.revenue) }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 6),
    "30d": Array.from(productSalesAcc["30d"].values())
      .map((p) => ({ ...p, revenue: Math.round(p.revenue) }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 6),
  };

  // ── Stock summary ──────────────────────────────────────────────────────────
  const stockItems = liveStockSummary.products.map((p) => {
    const available = p.godownFilled + p.officeStock;
    const isLowStock = Boolean(p.minStock && p.minStock > 0 && available <= p.minStock);
    return {
      productId: p.productId,
      productName: p.productName,
      isCylinder: p.isCylinder,
      godownFilled: p.godownFilled,
      godownEmpty: p.godownEmpty,
      officeStock: p.officeStock,
      totalFilled: p.totalFilled,
      minStock: p.minStock,
      maxStock: p.maxStock,
      unitCost: p.unitCost,
      saleRate: p.saleRate,
      isLowStock,
    };
  });

  const totalGodownFilled = stockItems.reduce((s, p) => s + p.godownFilled, 0);
  const totalGodownEmpty = stockItems.reduce((s, p) => s + p.godownEmpty, 0);
  const totalOfficeStock = stockItems.reduce((s, p) => s + p.officeStock, 0);
  const lowStockCount = stockItems.filter((p) => p.isLowStock).length;

  // ── Renewal alerts ─────────────────────────────────────────────────────────
  const renewalAlerts: RenewalAlertItem[] = [];
  for (const a of assets) {
    if (!a.nextRenewalDate) continue;
    const daysLeft = getDaysUntilRenewal(a.nextRenewalDate);
    if (daysLeft <= 30) {
      const s = getRenewalStatus(daysLeft);
      if (s !== "ok") {
        renewalAlerts.push({
          id: a.id,
          name: a.name,
          assetType: a.assetType,
          daysLeft,
          status: s,
        });
      }
    }
  }
  renewalAlerts.sort((a, b) => a.daysLeft - b.daysLeft);

  // ── Credit ledger net commercial receivables ───────────────────────────────
  let creditIssued = 0;
  let creditPaid = 0;
  for (const g of creditAgg) {
    if (g.type === "CREDIT") creditIssued += g._sum.amount ?? 0;
    else creditPaid += g._sum.amount ?? 0;
  }
  const commercialReceivables = Math.max(0, Math.round(creditIssued - creditPaid));

  // ── Top 5 Commercial Debtors (Net Udhari > 0) ────────────────────────────
  const debtorNetMap = new Map<string, number>();
  for (const row of creditByCustomerType) {
    const amt = row._sum.amount ?? 0;
    const prev = debtorNetMap.get(row.customerId) ?? 0;
    debtorNetMap.set(row.customerId, row.type === "CREDIT" ? prev + amt : prev - amt);
  }
  const topDebtorIds = Array.from(debtorNetMap.entries())
    .filter(([, bal]) => bal > 0.5)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const topDebtorCustomers =
    topDebtorIds.length > 0
      ? await db.customer.findMany({
          where: { agencyId, id: { in: topDebtorIds.map(([id]) => id) } },
          select: { id: true, name: true, customerCode: true },
        })
      : [];
  const customerInfoMap = new Map(topDebtorCustomers.map((c) => [c.id, c]));

  const topDebtors = topDebtorIds.map(([id, balance]) => {
    const info = customerInfoMap.get(id);
    return {
      customerId: id,
      name: info?.name || "Customer",
      customerCode: info?.customerCode ?? null,
      balance: Math.round(balance),
    };
  });

  const agencyLiquidity = agencyAccounts.reduce((s, acc) => s + acc.currentBalance, 0);

  // ── Pending claims unified list ────────────────────────────────────────────
  const pendingClaims: PendingClaimRow[] = [
    ...pendingLeaves.map((l) => ({
      id: l.id,
      kind: "LEAVE" as const,
      employeeName: l.employee.name,
      title: `${l.leaveType.replace(/_/g, " ")} (${l.totalDays}d)`,
      meta: `${formatDate(l.startDate)} – ${formatDate(l.endDate)}`,
      status: l.status,
      href: "/admin/approvals?tab=leave",
    })),
    ...pendingSalaries.map((s) => ({
      id: s.id,
      kind: "SALARY" as const,
      employeeName: s.employee.name,
      title: `${s.type.replace(/_/g, " ")}`,
      meta: `₹${Math.round(s.amount).toLocaleString("en-IN")}${s.month && s.year ? ` · ${s.month}/${s.year}` : ""}`,
      status: s.status,
      href: "/admin/approvals?tab=salary",
    })),
    ...pendingEmployeeExpenses.map((e) => ({
      id: e.id,
      kind: "EXPENSE" as const,
      employeeName: e.submittedBy.name,
      title: e.categoryLabel,
      meta: `₹${Math.round(e.amount).toLocaleString("en-IN")} · ${formatDate(e.expenseDate)}`,
      status: e.status,
      href: "/admin/approvals?tab=expense",
    })),
  ];

  const totalPendingGovernance =
    pendingSummariesCount +
    pendingLoadsCount +
    pendingSalariesCount +
    pendingLeavesCount +
    pendingEmployeeExpensesCount +
    pendingGodownEntriesCount +
    pendingGodownDayEndCount +
    pendingCashierReportsCount;

  // ── Fleet metrics & per-vehicle capacity utilization across windows ────────
  const activeVehicles = deliveryVehicles.filter((v) => v.status === "ACTIVE").length;
  const maintenanceVehicles = deliveryVehicles.filter((v) => v.status === "MAINTENANCE").length;

  function buildFleetForKeys(keySet: Set<string>): FleetWindowSummary {
    const tripsInWin = trips30d.filter((tr) => keySet.has(toTzDateKey(tr.date, tz)));
    const byVeh = new Map<
      string,
      { loaded: number; delivered: number; latestStatus: string; tripCount: number }
    >();
    for (const tr of tripsInWin) {
      const prev = byVeh.get(tr.vehicle.id) ?? {
        loaded: 0,
        delivered: 0,
        latestStatus: tr.tripStatus,
        tripCount: 0,
      };
      prev.loaded += tr.cylindersLoaded;
      prev.delivered += tr.cylindersDelivered;
      prev.tripCount += 1;
      byVeh.set(tr.vehicle.id, prev);
    }

    return {
      totalVehicles: deliveryVehicles.length,
      activeVehicles,
      maintenanceVehicles,
      outForDeliveryCount: tripsInWin.filter((tr) => tr.tripStatus === "OUT_FOR_DELIVERY").length,
      loadedCount: tripsInWin.filter((tr) => tr.tripStatus === "LOADED").length,
      returnedCount: tripsInWin.filter(
        (tr) => tr.tripStatus === "RETURNED" || tr.tripStatus === "PARTIAL_RETURN"
      ).length,
      totalLoaded: tripsInWin.reduce((s, tr) => s + tr.cylindersLoaded, 0),
      totalDelivered: tripsInWin.reduce((s, tr) => s + tr.cylindersDelivered, 0),
      vehicles: deliveryVehicles.map((v) => {
        const tripStats = byVeh.get(v.id);
        const loaded = tripStats?.loaded ?? 0;
        const delivered = tripStats?.delivered ?? 0;
        const completionPct = loaded > 0 ? Math.min(100, Math.round((delivered / loaded) * 100)) : 0;
        return {
          id: v.id,
          vehicleNo: v.vehicleNo,
          vehicleName: v.vehicleName,
          vehicleType: v.vehicleType,
          vehicleStatus: v.status,
          driverName: v.assignedTo?.name || "Unassigned",
          loadedCount: loaded,
          deliveredCount: delivered,
          tripCount: tripStats?.tripCount ?? 0,
          latestTripStatus: tripStats?.latestStatus ?? null,
          completionPct,
        };
      }),
    };
  }

  const fleetByWindow: Record<TimeWindowKey, FleetWindowSummary> = {
    today: buildFleetForKeys(todayKeySet),
    "7d": buildFleetForKeys(last7KeysSet),
    "30d": buildFleetForKeys(last30KeysSet),
  };

  // ── Live Attendance Monitoring Roster + Late Arrival + 7D Rate ─────────────
  const todayAttendanceByEmp = new Map<string, (typeof attendance7dRecords)[number]>();
  const att7dPresentMap = new Map<string, number>();
  for (const k of dayKeys60.slice(-7)) {
    att7dPresentMap.set(k, 0);
  }

  for (const rec of attendance7dRecords) {
    const recKey = toTzDateKey(rec.date, tz);
    if (recKey === todayKey) {
      todayAttendanceByEmp.set(rec.employeeId, rec);
    }
    if (att7dPresentMap.has(recKey) && (rec.status === "PRESENT" || rec.status === "HALF_DAY")) {
      att7dPresentMap.set(recKey, (att7dPresentMap.get(recKey) ?? 0) + 1);
    }
  }

  // Compute attendance donut/KPI counts from the exact same live roster map
  let attPresent = 0;
  let attExplicitAbsent = 0;
  let attHalfDay = 0;
  let attOnLeave = 0;
  const attMissingNames: string[] = [];

  for (const emp of activeStaffList) {
    const rec = todayAttendanceByEmp.get(emp.id);
    if (!rec) {
      attMissingNames.push(emp.name);
    } else if (rec.status === "PRESENT") {
      attPresent += 1;
    } else if (rec.status === "HALF_DAY") {
      attHalfDay += 1;
    } else if (rec.status === "ON_LEAVE") {
      attOnLeave += 1;
    } else if (rec.status === "ABSENT") {
      attExplicitAbsent += 1;
    }
  }

  const attendanceData = {
    available: true,
    total: activeStaffList.length,
    present: attPresent,
    absent: attExplicitAbsent + attMissingNames.length,
    halfDay: attHalfDay,
    onLeave: attOnLeave,
    missing: attMissingNames,
  };

  let shiftStartMins: number | null = null;
  let shiftGrace = 15;
  if (defaultWorkShift?.startTime) {
    const [sh, sm] = defaultWorkShift.startTime.split(":").map(Number);
    if (!Number.isNaN(sh) && !Number.isNaN(sm)) {
      shiftStartMins = sh * 60 + sm;
      shiftGrace = defaultWorkShift.gracePeriod ?? 15;
    }
  }

  const attendanceRoster: AttendanceStaffRow[] = activeStaffList.map((emp) => {
    const rec = todayAttendanceByEmp.get(emp.id);
    let lateMinutes = 0;
    if (rec?.punchIn && shiftStartMins !== null) {
      const { hour, minute } = getTzHourMinute(rec.punchIn, tz);
      const pinMins = hour * 60 + minute;
      if (pinMins > shiftStartMins + shiftGrace) {
        lateMinutes = pinMins - shiftStartMins;
      }
    }
    const roleLabel = t.has(`roles.${emp.role}`)
      ? t(`roles.${emp.role}`)
      : emp.role.replace(/_/g, " ");

    return {
      id: emp.id,
      name: emp.name,
      roleLabel,
      status: rec ? rec.status : "UNPUNCHED",
      punchInDisplay: rec?.punchIn ? formatTzTimeShort(rec.punchIn, tz) : null,
      punchOutDisplay: rec?.punchOut ? formatTzTimeShort(rec.punchOut, tz) : null,
      lateMinutes,
      hasGps: Boolean(rec?.punchInLat !== null && rec?.punchInLat !== undefined && rec?.punchInLng !== null && rec?.punchInLng !== undefined),
    };
  });

  const lateCount = attendanceRoster.filter((r) => r.lateMinutes > 0).length;
  const gpsVerifiedCount = attendanceRoster.filter((r) => r.hasGps).length;

  const attendance7dTrend = dayKeys60.slice(-7).map((k) => {
    const presentCnt = att7dPresentMap.get(k) ?? 0;
    const ratePct = activeStaffList.length > 0 ? Math.round((presentCnt / activeStaffList.length) * 100) : 0;
    return {
      dateKey: k,
      label: formatTrendLabel(k),
      presentCount: presentCnt,
      ratePct,
    };
  });

  const deliveryTargetsList = monthDeliveryTargets.map((dt) => {
    const liveAchieved = Math.max(dt.achievedQty, mtdDeliveriesByDriver.get(dt.employee.id) ?? 0);
    const pct = dt.targetQty > 0 ? Math.min(100, Math.round((liveAchieved / dt.targetQty) * 100)) : 0;
    return {
      id: dt.id,
      employeeName: dt.employee.name,
      targetQty: dt.targetQty,
      achievedQty: liveAchieved,
      pct,
    };
  });

  const pendingChequesTotal = pendingCheques.reduce((s, c) => s + c.amount, 0);

  function buildClosingsForKeys(keySet: Set<string>): CylinderClosingWindowSummary {
    const list = cylinderClosings30d.filter(
      (c) => keySet.has(c.dateKey) || keySet.has(toTzDateKey(c.date, tz))
    );
    return {
      totalCount: list.length,
      confirmedCount: list.filter((c) => c.status === "CONFIRMED").length,
      pendingCount: list.filter((c) => c.status !== "CONFIRMED").length,
      netVariance: list.reduce(
        (s, c) => s + Math.abs(c.filledVariance) + Math.abs(c.emptyVariance),
        0
      ),
      damagedCount: list.reduce((s, c) => s + c.totalDamaged, 0),
    };
  }

  const cylinderClosingsByWindow: Record<TimeWindowKey, CylinderClosingWindowSummary> = {
    today: buildClosingsForKeys(todayKeySet),
    "7d": buildClosingsForKeys(last7KeysSet),
    "30d": buildClosingsForKeys(last30KeysSet),
  };

  const payload: AdminDashboardData = {
    agency: {
      name: agency?.name || "Gas Agency",
      oilCompany: agency?.oilCompany ?? null,
      distributorCode: agency?.distributorCode ?? null,
      city: agency?.city || "",
      state: agency?.state || "",
      subscriptionPlan: agency?.subscriptionPlan || "basic",
      timezone: tz,
      maxUsers: agency?.maxUsers ?? 10,
      themeColor: agency?.themeColor || "#2563eb",
      enabledFeatures: agency?.enabledFeatures ?? [],
    },
    adminName,
    todayDisplay: formatTzDateDisplay(new Date(), tz),
    lastSyncedTime: formatTzTimeDisplay(new Date(), tz),
    windows: {
      today: {
        ...curToday,
        salesDeltaPct: calcDeltaPct(curToday.totalSales, prevYesterday.totalSales),
        cylindersDeltaPct: calcDeltaPct(curToday.totalCylinders, prevYesterday.totalCylinders),
      },
      "7d": {
        ...cur7d,
        salesDeltaPct: calcDeltaPct(cur7d.totalSales, prev7d.totalSales),
        cylindersDeltaPct: calcDeltaPct(cur7d.totalCylinders, prev7d.totalCylinders),
      },
      "30d": {
        ...cur30d,
        salesDeltaPct: calcDeltaPct(cur30d.totalSales, prev30d.totalSales),
        cylindersDeltaPct: calcDeltaPct(cur30d.totalCylinders, prev30d.totalCylinders),
      },
    },
    kpis: {
      monthExpenses: Math.round(monthExpenses),
      activeStaffCount: totalStaff,
      deliveryBoysCount,
      activeCustomersCount,
      agencyLiquidity: Math.round(agencyLiquidity),
      commercialReceivables,
      openComplaintsCount,
    },
    trend30d,
    productSales,
    expenseCategories,
    stock: {
      items: stockItems,
      totalGodownFilled,
      totalGodownEmpty,
      totalOfficeStock,
      lowStockCount,
    },
    governance: {
      totalPending: totalPendingGovernance,
      counts: {
        dailySummaries: pendingSummariesCount,
        deliveryLoads: pendingLoadsCount,
        salaryRequests: pendingSalariesCount,
        leaveRequests: pendingLeavesCount,
        employeeExpenses: pendingEmployeeExpensesCount,
        godownEntries: pendingGodownEntriesCount,
        godownDayEnd: pendingGodownDayEndCount,
        cashierReports: pendingCashierReportsCount,
      },
      recentSummaries: recentSummaries.map((s) => ({
        id: s.id,
        date: s.date.toISOString(),
        status: s.status,
        submittedByName: s.submittedBy.name,
        submittedByRole: s.submittedBy.role,
        submittedByRoleLabel: t.has(`roles.${s.submittedBy.role}`)
          ? t(`roles.${s.submittedBy.role}`)
          : s.submittedBy.role.replace(/_/g, " "),
        managerNote: s.managerNote ?? null,
        approvedByManagerName: s.approvedByManager?.name ?? null,
      })),
      pendingLoads: pendingLoads.map((r) => ({
        id: r.id,
        date: r.date.toISOString(),
        requestedByName: r.requestedBy.name,
        totalRequested: r.totalRequested,
        status: r.status,
        notes: r.notes,
        items: Array.isArray(r.items)
          ? (r.items as Array<{ productName?: string; requestedQty?: number }>).map((it) => ({
              productName: String(it?.productName ?? "Item"),
              requestedQty: Number(it?.requestedQty ?? 0),
            }))
          : [],
      })),
      pendingClaims,
    },
    fleet: fleetByWindow,
    attendance: {
      ...attendanceData,
      lateCount,
      gpsVerifiedCount,
      shiftWindow: defaultWorkShift ? `${defaultWorkShift.startTime}–${defaultWorkShift.endTime}` : null,
      regularizationsPendingCount: pendingRegularizationsCount,
      regularizations: pendingRegularizations.map((reg) => ({
        id: reg.id,
        employeeName: reg.employee.name,
        date: reg.date.toISOString(),
        reason: reg.reason,
        status: reg.status,
      })),
      roster: attendanceRoster,
      trend7d: attendance7dTrend,
    },
    monitoring: {
      deliveryTargets: deliveryTargetsList,
      cylinderClosings: cylinderClosingsByWindow,
      pendingSecurityRequestsCount,
      pendingChequesCount: pendingCheques.length,
      pendingChequesAmount: Math.round(pendingChequesTotal),
      bouncedChequesCount,
      oilCompanyNetPayable: Math.round(oilCompanyLedgerSum._sum.amount ?? 0),
      recentComplaints: recentOpenComplaints.map((c) => ({
        id: c.id,
        customerName: c.customer.name,
        category: c.category,
        status: c.status,
        createdAt: c.createdAt.toISOString(),
      })),
      topDebtors,
      recentPlantArrivals: [
        ...recentGodownRecords.map(
          (g): PlantArrivalRow & { sortMs: number; createdMs: number } => ({
            id: g.id,
            source: "TRUCK",
            vehicleNo: g.vehicleNo,
            productLabel: null,
            entryDate: g.entryDate.toISOString(),
            dateKey: toTzDateKey(g.entryDate, tz),
            filledReceived: g.filledCylindersReceived,
            emptyReturned: g.emptyCylindersReturned,
            status: g.status,
            ervNo: g.ervNo ?? null,
            sortMs: g.entryDate.getTime(),
            createdMs: g.createdAt.getTime(),
          })
        ),
        ...directPlantInventoryReceipts.map(
          (inv): PlantArrivalRow & { sortMs: number; createdMs: number } => ({
            id: `inv-${inv.id}`,
            source: "STOCK",
            vehicleNo: inv.invoiceNo
              ? `Inv ${inv.invoiceNo}`
              : inv.batchNo
              ? `Batch ${inv.batchNo}`
              : inv.product?.name || inv.productName || "Direct Plant Receipt",
            productLabel: inv.product?.name || inv.productName || null,
            entryDate: inv.date.toISOString(),
            dateKey: toTzDateKey(inv.date, tz),
            filledReceived: inv.stockType === "FILLED" ? inv.qty : 0,
            emptyReturned: inv.stockType === "EMPTY" ? inv.qty : 0,
            status: "APPROVED",
            ervNo: null,
            sortMs: inv.date.getTime(),
            createdMs: inv.createdAt.getTime(),
          })
        ),
      ]
        .sort((a, b) => (b.sortMs !== a.sortMs ? b.sortMs - a.sortMs : b.createdMs - a.createdMs))
        .slice(0, 20)
        .map((item): PlantArrivalRow => ({
          id: item.id,
          source: item.source,
          vehicleNo: item.vehicleNo,
          productLabel: item.productLabel,
          entryDate: item.entryDate,
          dateKey: item.dateKey,
          filledReceived: item.filledReceived,
          emptyReturned: item.emptyReturned,
          status: item.status,
          ervNo: item.ervNo,
        })),
      todayDateKey: todayKey,
      workflowWindows: ((): Record<TimeWindowKey | "all", WorkflowWindowCounts> => {
        const sumKeys = pendingSummaryDates.map((r) => toTzDateKey(r.date, tz));
        const loadKeys = pendingLoadDates.map((r) => toTzDateKey(r.date, tz));
        const regKeys = pendingRegularizationDates.map((r) => toTzDateKey(r.date, tz));
        const gdeKeys = pendingGodownDayEndKeys.map((r) => r.dateKey);
        const cvrKeys = pendingCashierReportKeys.map((r) => r.dateKey);
        const countByCutoff = (keys: string[], cutoff: string | null) =>
          cutoff ? keys.filter((k) => k >= cutoff).length : keys.length;
        const buildWin = (cutoff: string | null): WorkflowWindowCounts => ({
          dailySummaries: countByCutoff(sumKeys, cutoff),
          deliveryLoads: countByCutoff(loadKeys, cutoff),
          regularizations: countByCutoff(regKeys, cutoff),
          godownDayEnd: countByCutoff(gdeKeys, cutoff),
          cashierReports: countByCutoff(cvrKeys, cutoff),
          lowStock: lowStockCount,
        });
        return {
          today: buildWin(todayKey),
          "7d": buildWin(sevenDaysKey),
          "30d": buildWin(thirtyDaysKey),
          all: buildWin(null),
        };
      })(),
      priorityTasks: priorityTasksRaw.map(
        (t): PriorityTaskDTO => ({
          id: t.id,
          title: t.title,
          description: t.description,
          category: t.category,
          priority: t.priority,
          status: t.status,
          dueDate: t.dueDate ? t.dueDate.toISOString() : null,
          completedAt: t.completedAt ? t.completedAt.toISOString() : null,
          createdAt: t.createdAt.toISOString(),
          updatedAt: t.updatedAt.toISOString(),
          createdByName: t.createdBy?.name ?? "Admin",
        })
      ),
    },
    latestClosing: latestClosing
      ? {
          id: latestClosing.id,
          date: latestClosing.date.toISOString(),
          totalCollection: latestClosing.totalCollection,
          totalCashCollected: latestClosing.totalCashCollected,
          totalOnlinePayment: latestClosing.totalOnlinePayment,
          totalUdhari: latestClosing.totalUdhari,
          cashOnHand: latestClosing.cashOnHand,
          shortageAmount: latestClosing.shortageAmount,
          excessAmount: latestClosing.excessAmount,
          status: latestClosing.status,
          cashierStatus: latestClosing.cashierStatus,
        }
      : null,
    agencyAccounts,
    renewalAlerts,
    labels: {
      title: t("dashboard.title"),
      welcome: t("dashboard.welcome"),
      noData: t("common.noData"),
      review: t("common.review"),
      viewAll: t("common.viewAll"),
      manage: t("common.manage"),
    },
  };

  return <AdminDashboardClient data={payload} />;
}
