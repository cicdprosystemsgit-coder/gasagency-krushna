import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { checkPermission } from "@/lib/rbac";
import { getLocalDayBounds, sortCatalogProducts } from "@/lib/stock-accounting";
import { reconcileStaffDay } from "@/lib/cylinder-reconciliation";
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
  DeliveryDashboardClient,
  type DeliveryDashboardData,
  type DeliveryTrendPoint,
  type DeliveryWindowKey,
  type DeliveryWindowMetrics,
} from "@/components/delivery-boy/DeliveryDashboardClient";

export const dynamic = "force-dynamic";

export default async function DeliveryBoyDashboard() {
  const session = await getSession();
  if (!session || session.role !== "DELIVERY_BOY" || !session.agencyId) redirect("/login");
  const agencyId = session.agencyId;
  const t = await getTranslations("deliveryBoy");
  const tCommon = await getTranslations("common");

  const { dayStart: todayStart, dayEnd: todayEnd, dateStr: todayKey } = getLocalDayBounds(new Date());
  const sixtyDaysAgoStart = new Date(todayStart.getTime() - 59 * 24 * 60 * 60 * 1000);

  const [agency, hasDeliveries, hasCustomers] = await Promise.all([
    getDashboardAgencyMeta(prisma, agencyId),
    checkPermission(session.userId, "deliveries", "read"),
    checkPermission(session.userId, "customers", "read"),
  ]);

  const tz = agency.timezone || "Asia/Kolkata";

  const [
    deliveries,
    deliveries60d,
    recentDeliveriesForPending,
    assignedVehicle,
    todayTrips,
    todayCountRequests,
    todayClosings,
    rawProducts,
  ] = await Promise.all([
    hasDeliveries
      ? prisma.deliveryRecord.findMany({
          where: { deliveredById: session.userId, agencyId, date: { gte: todayStart, lte: todayEnd } },
          include: {
            customer: { select: { name: true, phone: true, type: true } },
            product: { select: { name: true } },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    hasDeliveries
      ? prisma.deliveryRecord.findMany({
          where: { deliveredById: session.userId, agencyId, date: { gte: sixtyDaysAgoStart, lte: todayEnd } },
          select: {
            date: true,
            deliveredQty: true,
            returnedQty: true,
            cashCollected: true,
            creditAmount: true,
            paymentMode: true,
            partialCollectionMode: true,
            notes: true,
            productName: true,
            product: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
    hasDeliveries
      ? prisma.deliveryRecord.findMany({
          where: { deliveredById: session.userId, agencyId },
          include: {
            customer: { select: { name: true, phone: true, type: true } },
            product: { select: { name: true } },
          },
          orderBy: { date: "desc" },
          take: 150,
        })
      : Promise.resolve([]),
    hasDeliveries
      ? prisma.deliveryVehicle.findFirst({
          where: { assignedToId: session.userId, agencyId },
          select: { id: true, vehicleNo: true, vehicleName: true, vehicleType: true, status: true },
        })
      : Promise.resolve(null),
    hasDeliveries
      ? prisma.vehicleTripLog.findMany({
          where: { agencyId, isDeleted: false, date: { gte: todayStart, lte: todayEnd }, vehicle: { assignedToId: session.userId } },
          orderBy: [{ tripNumber: "asc" }, { createdAt: "asc" }],
          select: {
            id: true,
            vehicleId: true,
            tripNumber: true,
            cylindersLoaded: true,
            cylindersDelivered: true,
            cylindersReturned: true,
            tripStatus: true,
            departureTime: true,
            returnTime: true,
            items: true,
            notes: true,
          },
        })
      : Promise.resolve([]),
    hasDeliveries
      ? prisma.deliveryCountRequest.findMany({
          where: { agencyId, requestedById: session.userId, date: { gte: todayStart, lte: todayEnd } },
          orderBy: [{ tripNumber: "desc" }, { createdAt: "desc" }],
          include: { reviewedBy: { select: { name: true } }, fulfilledBy: { select: { name: true } } },
        })
      : Promise.resolve([]),
    hasDeliveries
      ? prisma.cylinderClosing.findMany({
          where: { agencyId, deliveryBoyId: session.userId, dateKey: todayKey },
          include: { items: { orderBy: { createdAt: "asc" } } },
          orderBy: [{ tripNumber: "asc" }, { createdAt: "asc" }],
        })
      : Promise.resolve([]),
    prisma.product.findMany({
      where: { agencyId, isActive: true, isDeleted: false },
      select: { id: true, name: true, isCylinder: true, sortOrder: true },
    }),
  ]);

  const sortedProducts = sortCatalogProducts(rawProducts);
  const productNameById = new Map(sortedProducts.map((p) => [p.id, p.name]));
  const fallbackProduct = sortedProducts.find((p) => p.isCylinder) || sortedProducts[0] || null;

  const reconciliation = reconcileStaffDay({
    staffId: session.userId,
    trips: todayTrips,
    countRequests: todayCountRequests.filter((r) => r.status === "FULFILLED" || r.status === "APPROVED"),
    deliveries,
    closings: todayClosings,
    fallbackProduct,
    productNameById,
  });

  const openPendingEmptyRecords = recentDeliveriesForPending
    .map((d) => ({
      ...d,
      emptyPendingQty: Math.max(0, (d.deliveredQty || 0) - (d.returnedQty || 0)),
    }))
    .filter((d) => d.emptyPendingQty > 0 || (d.pendingQty || 0) > 0);
  const totalOpenEmptyPendingQty = openPendingEmptyRecords.reduce((s, d) => s + d.emptyPendingQty, 0);

  const todayCountRequest = todayCountRequests[0] || null;
  let todayTrip: DeliveryDashboardData["todayTrip"] = null;
  if (todayTrips.length > 0) {
    const mergedByProduct = new Map<
      string,
      { productId: string; productName: string; loaded: number; unsoldReturned: number; emptyReturned: number }
    >();
    let sumLoaded = 0;
    let sumDelivered = 0;
    let sumReturned = 0;
    for (const tr of todayTrips) {
      sumLoaded += tr.cylindersLoaded || 0;
      const trRet = tr.tripStatus === "RETURNED" || tr.tripStatus === "PARTIAL_RETURN";
      if (trRet) {
        sumDelivered += tr.cylindersDelivered || 0;
        sumReturned += tr.cylindersReturned || 0;
      }
      const rawItems = Array.isArray(tr.items) ? (tr.items as Array<Record<string, unknown>>) : [];
      for (const it of rawItems) {
        if (!it?.productId || typeof it.productId !== "string") continue;
        const prev = mergedByProduct.get(it.productId);
        mergedByProduct.set(it.productId, {
          productId: it.productId,
          productName: (typeof it.productName === "string" ? it.productName : prev?.productName) || "Cylinder",
          loaded: (prev?.loaded || 0) + (Number(it.loaded) || 0),
          unsoldReturned: (prev?.unsoldReturned || 0) + (trRet ? Number(it.unsoldReturned) || 0 : 0),
          emptyReturned: (prev?.emptyReturned || 0) + (trRet ? Number(it.emptyReturned) || 0 : 0),
        });
      }
    }
    const latestTrip = todayTrips[todayTrips.length - 1];
    const hasActiveTrip = todayTrips.some(
      (tr) => tr.tripStatus === "OUT_FOR_DELIVERY" || tr.tripStatus === "LOADED"
    );
    todayTrip = {
      id: latestTrip.id,
      tripNumber: todayTrips.length,
      cylindersLoaded: sumLoaded,
      cylindersDelivered: sumDelivered,
      cylindersReturned: sumReturned,
      tripStatus: hasActiveTrip ? "OUT_FOR_DELIVERY" : latestTrip.tripStatus,
      departureTime: todayTrips[0].departureTime,
      returnTime: latestTrip.returnTime,
      items: Array.from(mergedByProduct.values()),
      notes: latestTrip.notes,
    };
  }

  const totalDelivered = reconciliation.deliveredQty || deliveries.reduce((a, d) => a + d.deliveredQty, 0);
  const totalCash = deliveries.reduce((a, d) => {
    const isDom = d.customer.type === "DOMESTIC";
    const isPartial = d.paymentMode === "PARTIAL";
    if (isPartial && isDom) {
      return a + d.cashCollected + (d.creditAmount || 0);
    }
    return a + d.cashCollected;
  }, 0);
  const totalPendingToday = reconciliation.customerEmptyPendingQty + reconciliation.bookingPendingQty;
  const totalShortToday = reconciliation.hasReturnedTripOrClosing ? reconciliation.shortQty : 0;

  const trendKeys30: string[] = [];
  const trendMap = new Map<string, DeliveryTrendPoint>();
  for (let i = 29; i >= 0; i--) {
    const dk = toTzDateKey(new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000), tz);
    trendKeys30.push(dk);
    trendMap.set(dk, {
      dateKey: dk,
      label: formatTrendLabel(dk),
      deliveredQty: 0,
      returnedQty: 0,
      cashCollected: 0,
      totalRevenue: 0,
    });
  }

  for (const d of deliveries60d) {
    const pt = trendMap.get(toTzDateKey(new Date(d.date), tz));
    if (!pt) continue;
    const res = resolveDeliveryPayment(d);
    pt.deliveredQty += d.deliveredQty;
    pt.returnedQty += d.returnedQty;
    pt.cashCollected += res.cashVal;
    pt.totalRevenue += res.cashVal + res.onlineVal + res.creditVal;
  }

  const computeWindow = (days: number, offsetDays: number) => {
    const allowed = new Set<string>();
    for (let i = offsetDays; i < offsetDays + days; i++) {
      allowed.add(toTzDateKey(new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000), tz));
    }

    let deliveredQty = 0;
    let returnedQty = 0;
    let customersCount = 0;
    let cash = 0;
    let online = 0;
    let credit = 0;
    const prodMap = new Map<string, { name: string; qty: number; revenue: number }>();

    for (const d of deliveries60d) {
      if (!allowed.has(toTzDateKey(new Date(d.date), tz))) continue;
      customersCount += 1;
      deliveredQty += d.deliveredQty;
      returnedQty += d.returnedQty;
      const res = resolveDeliveryPayment(d);
      cash += res.cashVal;
      online += res.onlineVal;
      credit += res.creditVal;
      const pname = d.product?.name || d.productName || "Cylinder";
      const prev = prodMap.get(pname) ?? { name: pname, qty: 0, revenue: 0 };
      prev.qty += d.deliveredQty;
      prev.revenue += res.cashVal + res.onlineVal + res.creditVal;
      prodMap.set(pname, prev);
    }

    return {
      metrics: {
        deliveredQty,
        returnedQty,
        customersCount,
        cash,
        online,
        credit,
        totalRevenue: cash + online + credit,
        revenueDeltaPct: null as number | null,
        deliveredDeltaPct: null as number | null,
      },
      products: Array.from(prodMap.values()).sort((a, b) => b.qty - a.qty).slice(0, 6),
    };
  };

  const wToday = computeWindow(1, 0);
  const wYest = computeWindow(1, 1);
  wToday.metrics.revenueDeltaPct = calcDeltaPct(wToday.metrics.totalRevenue, wYest.metrics.totalRevenue);
  wToday.metrics.deliveredDeltaPct = calcDeltaPct(wToday.metrics.deliveredQty, wYest.metrics.deliveredQty);

  const w7 = computeWindow(7, 0);
  const w7Prev = computeWindow(7, 7);
  w7.metrics.revenueDeltaPct = calcDeltaPct(w7.metrics.totalRevenue, w7Prev.metrics.totalRevenue);
  w7.metrics.deliveredDeltaPct = calcDeltaPct(w7.metrics.deliveredQty, w7Prev.metrics.deliveredQty);

  const w30 = computeWindow(30, 0);
  const w30Prev = computeWindow(30, 30);
  w30.metrics.revenueDeltaPct = calcDeltaPct(w30.metrics.totalRevenue, w30Prev.metrics.totalRevenue);
  w30.metrics.deliveredDeltaPct = calcDeltaPct(w30.metrics.deliveredQty, w30Prev.metrics.deliveredQty);

  const windows: Record<DeliveryWindowKey, DeliveryWindowMetrics> = {
    today: wToday.metrics,
    "7d": w7.metrics,
    "30d": w30.metrics,
  };

  const payload: DeliveryDashboardData = {
    driverName: session.name,
    agency,
    todayDisplay: formatTzDateDisplay(new Date(), tz),
    lastSyncedTime: formatTzTimeDisplay(new Date(), tz),
    todayKey,
    permissions: { hasDeliveries, hasCustomers },
    assignedVehicle,
    todayTrip,
    todayCountRequest: todayCountRequest
      ? {
          id: todayCountRequest.id,
          status: todayCountRequest.status,
          totalRequested: todayCountRequest.totalRequested,
          totalLoaded: todayCountRequest.totalLoaded ?? 0,
          fulfilledItems: todayCountRequest.fulfilledItems,
          fuelLitres: todayCountRequest.fuelLitres,
          fuelAmount: todayCountRequest.fuelAmount,
          fulfilledBy: todayCountRequest.fulfilledBy,
          tripNumber: todayCountRequest.tripNumber || 1,
        }
      : null,
    todayCountRequestsLength: todayCountRequests.length,
    reconciliation,
    windows,
    trend30d: trendKeys30.map((k) => trendMap.get(k)!),
    productMix: {
      today: wToday.products,
      "7d": w7.products,
      "30d": w30.products,
    },
    kpis: {
      totalDelivered,
      totalCash,
      totalPendingToday,
      totalOpenEmptyPendingQty,
      totalShortToday,
      customersVisited: deliveries.length,
    },
    openPendingEmptyRecords: openPendingEmptyRecords.slice(0, 14).map((d) => ({
      id: d.id,
      date: d.date.toISOString(),
      deliveredQty: d.deliveredQty,
      returnedQty: d.returnedQty,
      pendingQty: d.pendingQty || 0,
      emptyPendingQty: d.emptyPendingQty,
      customerName: d.customer.name,
      customerPhone: d.customer.phone,
      productName: d.product?.name || d.productName || "Cylinder",
    })),
    todayDeliveries: deliveries.map((d) => ({
      id: d.id,
      customerName: d.customer.name,
      customerPhone: d.customer.phone,
      productName: d.product?.name || d.productName || "Cylinder",
      deliveredQty: d.deliveredQty,
      returnedQty: d.returnedQty,
      pendingQty: d.pendingQty || 0,
      emptyPendingQty: Math.max(0, (d.deliveredQty || 0) - (d.returnedQty || 0)),
      cashVal:
        d.cashCollected +
        (d.paymentMode === "PARTIAL" && d.customer.type === "DOMESTIC" ? d.creditAmount || 0 : 0),
    })),
    labels: {
      myDashboard: t("myDashboard"),
      hello: t("hello"),
      addDelivery: t("addDelivery"),
      deliveredToday: t("deliveredToday"),
      cashCollected: t("cashCollected"),
      pending: t("pending"),
      customersVisited: t("customersVisited"),
      todayDeliveries: t("todayDeliveries"),
      customer: t("customer"),
      product: t("product"),
      qty: t("qty"),
      cash: t("cash"),
      status: t("status"),
      done: t("done"),
      viewAll: tCommon("viewAll"),
      todayLower: tCommon("today").toLowerCase(),
      myDeliveries: t("myDeliveries"),
      deliveryLedger: t("deliveryLedger"),
      creditLedger: t("creditLedger"),
    },
  };

  return <DeliveryDashboardClient data={payload} />;
}
