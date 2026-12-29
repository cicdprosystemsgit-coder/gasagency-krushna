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
  GodownDashboardClient,
  type GodownDashboardData,
  type GodownFleetRow,
  type GodownTrendPoint,
  type GodownWindowKey,
  type GodownWindowMetrics,
} from "@/components/godown-keeper/GodownDashboardClient";

export const dynamic = "force-dynamic";

export default async function GodownKeeperDashboard() {
  const session = await getSession();
  if (!session || session.role !== "GODOWN_KEEPER" || !session.agencyId) redirect("/login");
  const agencyId = session.agencyId;
  const t = await getTranslations("godownKeeper");

  const [agency, hasGodown, hasInventory] = await Promise.all([
    getDashboardAgencyMeta(prisma, agencyId),
    checkPermission(session.userId, "godown", "read"),
    checkPermission(session.userId, "inventory", "read"),
  ]);

  const tz = agency.timezone || "Asia/Kolkata";
  const { todayStart, todayEnd } = getAgencyTodayRange(tz);
  const sixtyDaysAgoStart = new Date(todayStart.getTime() - 59 * 24 * 60 * 60 * 1000);

  const [
    recentRecords,
    arrivals60d,
    todayTrips,
    trips60d,
    vehicles,
    approvedDeliveryLoads,
    pendingApprovalsTotal,
    liveStockSummary,
  ] = await Promise.all([
    hasGodown
      ? prisma.godownRecord.findMany({
          where: { agencyId, isDeleted: false },
          orderBy: { entryDate: "desc" },
          take: 20,
          include: { submittedBy: { select: { name: true } } },
        })
      : Promise.resolve([]),
    hasGodown
      ? prisma.godownRecord.findMany({
          where: { agencyId, isDeleted: false, entryDate: { gte: sixtyDaysAgoStart, lte: todayEnd } },
          select: {
            entryDate: true,
            filledCylindersReceived: true,
            emptyCylindersReturned: true,
            status: true,
          },
        })
      : Promise.resolve([]),
    hasGodown
      ? prisma.vehicleTripLog.findMany({
          where: { agencyId, isDeleted: false, date: { gte: todayStart, lte: todayEnd } },
          include: {
            vehicle: {
              select: {
                vehicleNo: true,
                vehicleName: true,
                assignedTo: { select: { name: true } },
              },
            },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    hasGodown
      ? prisma.vehicleTripLog.findMany({
          where: { agencyId, isDeleted: false, date: { gte: sixtyDaysAgoStart, lte: todayEnd } },
          select: {
            vehicleId: true,
            date: true,
            cylindersLoaded: true,
            cylindersDelivered: true,
            tripStatus: true,
          },
        })
      : Promise.resolve([]),
    hasGodown
      ? prisma.deliveryVehicle.findMany({
          where: { agencyId },
          include: { assignedTo: { select: { name: true } } },
          orderBy: { vehicleNo: "asc" },
        })
      : Promise.resolve([]),
    prisma.deliveryCountRequest.findMany({
      where: {
        agencyId,
        status: { in: ["APPROVED", "PENDING"] },
        isDirectFill: false,
        tripLogId: null,
      },
      include: {
        requestedBy: {
          select: {
            name: true,
            assignedVehicle: { select: { vehicleNo: true, vehicleName: true } },
          },
        },
      },
      orderBy: { date: "desc" },
    }),
    hasGodown
      ? prisma.godownRecord.count({ where: { agencyId, isDeleted: false, status: "PENDING" } })
      : Promise.resolve(0),
    getAgencyLiveStockSummary(agencyId, todayEnd),
  ]);

  const allDeliveryLoads = approvedDeliveryLoads || [];
  const pendingDeliveryLoads = allDeliveryLoads.filter((r) => r.status === "APPROVED");
  const pendingRequestsToAccept = allDeliveryLoads.filter((r) => r.status === "PENDING");

  const activeTrips = todayTrips.filter(
    (tr) => tr.tripStatus === "OUT_FOR_DELIVERY" || tr.tripStatus === "LOADED"
  );
  const completedTripsCount = todayTrips.filter((tr) => tr.tripStatus === "RETURNED").length;

  const trendKeys30: string[] = [];
  const trendMap = new Map<string, GodownTrendPoint>();
  for (let i = 29; i >= 0; i--) {
    const dk = toTzDateKey(new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000), tz);
    trendKeys30.push(dk);
    trendMap.set(dk, {
      dateKey: dk,
      label: formatTrendLabel(dk),
      arrivals: 0,
      filledIn: 0,
      trips: 0,
      cylsLoaded: 0,
    });
  }

  for (const a of arrivals60d) {
    const pt = trendMap.get(toTzDateKey(new Date(a.entryDate), tz));
    if (!pt) continue;
    pt.arrivals += 1;
    pt.filledIn += a.filledCylindersReceived;
  }
  for (const tr of trips60d) {
    const pt = trendMap.get(toTzDateKey(new Date(tr.date), tz));
    if (!pt) continue;
    pt.trips += 1;
    pt.cylsLoaded += tr.cylindersLoaded || 0;
  }

  const computeWindow = (days: number, offsetDays: number): GodownWindowMetrics => {
    const allowed = new Set<string>();
    for (let i = offsetDays; i < offsetDays + days; i++) {
      allowed.add(toTzDateKey(new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000), tz));
    }
    let arrivalsCount = 0;
    let filledReceived = 0;
    let emptyReturned = 0;
    let pendingArrivals = 0;
    let tripsCount = 0;
    let cylsLoaded = 0;
    let cylsDelivered = 0;
    let returnedTripsCount = 0;

    for (const a of arrivals60d) {
      if (!allowed.has(toTzDateKey(new Date(a.entryDate), tz))) continue;
      arrivalsCount += 1;
      filledReceived += a.filledCylindersReceived;
      emptyReturned += a.emptyCylindersReturned;
      if (a.status === "PENDING") pendingArrivals += 1;
    }

    for (const tr of trips60d) {
      if (!allowed.has(toTzDateKey(new Date(tr.date), tz))) continue;
      tripsCount += 1;
      cylsLoaded += tr.cylindersLoaded || 0;
      cylsDelivered += tr.cylindersDelivered || 0;
      if (tr.tripStatus === "RETURNED" || tr.tripStatus === "PARTIAL_RETURN") returnedTripsCount += 1;
    }

    return {
      arrivalsCount,
      filledReceived,
      emptyReturned,
      pendingArrivals,
      tripsCount,
      cylsLoaded,
      cylsDelivered,
      returnedTripsCount,
      arrivalsDeltaPct: null,
      loadedDeltaPct: null,
    };
  };

  const wToday = computeWindow(1, 0);
  const wYest = computeWindow(1, 1);
  wToday.arrivalsDeltaPct = calcDeltaPct(wToday.filledReceived, wYest.filledReceived);
  wToday.loadedDeltaPct = calcDeltaPct(wToday.cylsLoaded, wYest.cylsLoaded);

  const w7 = computeWindow(7, 0);
  const w7Prev = computeWindow(7, 7);
  w7.arrivalsDeltaPct = calcDeltaPct(w7.filledReceived, w7Prev.filledReceived);
  w7.loadedDeltaPct = calcDeltaPct(w7.cylsLoaded, w7Prev.cylsLoaded);

  const w30 = computeWindow(30, 0);
  const w30Prev = computeWindow(30, 30);
  w30.arrivalsDeltaPct = calcDeltaPct(w30.filledReceived, w30Prev.filledReceived);
  w30.loadedDeltaPct = calcDeltaPct(w30.cylsLoaded, w30Prev.cylsLoaded);

  const windows: Record<GodownWindowKey, GodownWindowMetrics> = {
    today: wToday,
    "7d": w7,
    "30d": w30,
  };

  const computeFleet = (days: number) => {
    const allowed = new Set<string>();
    for (let i = 0; i < days; i++) {
      allowed.add(toTzDateKey(new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000), tz));
    }
    const perVehicle = new Map<string, { loaded: number; delivered: number; count: number }>();
    for (const tr of trips60d) {
      if (!allowed.has(toTzDateKey(new Date(tr.date), tz))) continue;
      const prev = perVehicle.get(tr.vehicleId) ?? { loaded: 0, delivered: 0, count: 0 };
      prev.loaded += tr.cylindersLoaded || 0;
      prev.delivered += tr.cylindersDelivered || 0;
      prev.count += 1;
      perVehicle.set(tr.vehicleId, prev);
    }
    let totalLoaded = 0;
    let totalDelivered = 0;
    const rows: GodownFleetRow[] = vehicles.map((v) => {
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
      saleRate: p.saleRate,
      isLowStock: min > 0 && p.totalFilled <= min,
    };
  });
  const lowStockCount = stockItems.filter((i) => i.isLowStock).length;

  const TRIP_STATUS_LABELS: Record<string, string> = {
    LOADED: t("LOADED"),
    OUT_FOR_DELIVERY: t("OUT_FOR_DELIVERY"),
    RETURNED: t("RETURNED"),
    PARTIAL_RETURN: t("PARTIAL_RETURN"),
  };

  const payload: GodownDashboardData = {
    keeperName: session.name,
    agency,
    todayDisplay: formatTzDateDisplay(new Date(), tz),
    lastSyncedTime: formatTzTimeDisplay(new Date(), tz),
    permissions: { hasGodown, hasInventory },
    windows,
    trend30d: trendKeys30.map((k) => trendMap.get(k)!),
    fleet: {
      today: computeFleet(1),
      "7d": computeFleet(7),
      "30d": computeFleet(30),
    },
    kpis: {
      activeTripsCount: activeTrips.length,
      completedTripsCount,
      pendingApprovalsCount: pendingApprovalsTotal,
      totalVehicles: vehicles.filter((v) => v.status === "ACTIVE").length,
      pendingRequestsCount: pendingRequestsToAccept.length,
      readyToLoadCount: pendingDeliveryLoads.length,
      lowStockCount,
    },
    stock: {
      items: stockItems,
      totalGodownFilled: stockItems.reduce((s, i) => s + i.godownFilled, 0),
      totalGodownEmpty: stockItems.reduce((s, i) => s + i.godownEmpty, 0),
      totalOfficeStock: stockItems.reduce((s, i) => s + i.officeStock, 0),
    },
    pendingRequestsToAccept: pendingRequestsToAccept.map((p) => ({
      id: p.id,
      requestedByName: p.requestedBy.name,
    })),
    pendingDeliveryLoads: pendingDeliveryLoads.map((p) => ({
      id: p.id,
      requestedByName: p.requestedBy.name,
    })),
    todayTrips: todayTrips.map((tr) => ({
      id: tr.id,
      tripNumber: tr.tripNumber || 1,
      vehicleNo: tr.vehicle.vehicleNo,
      vehicleName: tr.vehicle.vehicleName,
      driverName: tr.vehicle.assignedTo?.name ?? "—",
      cylindersLoaded: tr.cylindersLoaded,
      tripStatus: tr.tripStatus,
      statusLabel: TRIP_STATUS_LABELS[tr.tripStatus] || tr.tripStatus,
    })),
    feedRecords: recentRecords.map((r) => ({
      id: r.id,
      vehicleNo: r.vehicleNo,
      driverName: r.submittedBy?.name ?? null,
      status: r.status,
      entryDate: r.entryDate.toISOString(),
      filledCylindersReceived: r.filledCylindersReceived,
      emptyCylindersReturned: r.emptyCylindersReturned,
      items: r.items,
      ervNo: r.ervNo,
      submittedBy: r.submittedBy,
    })),
    feedTrips: todayTrips.map((tr) => ({
      id: tr.id,
      cylindersLoaded: tr.cylindersLoaded,
      cylindersDelivered: tr.cylindersDelivered,
      cylindersReturned: tr.cylindersReturned,
      tripStatus: tr.tripStatus,
      departureTime: tr.departureTime ? tr.departureTime.toISOString() : null,
      returnTime: tr.returnTime ? tr.returnTime.toISOString() : null,
      createdAt: tr.createdAt.toISOString(),
      items: tr.items,
      notes: tr.notes,
      vehicle: tr.vehicle,
    })),
    feedRequests: allDeliveryLoads.map((req) => ({
      id: req.id,
      date: req.date.toISOString(),
      totalRequested: req.totalRequested,
      totalLoaded: req.totalLoaded ?? 0,
      status: req.status,
      createdAt: req.createdAt.toISOString(),
      requestedBy: req.requestedBy,
      notes: req.notes,
    })),
    labels: {
      title: t("title"),
      goToOperations: t("goToOperations"),
      officeStock: t("officeStock"),
      companyArrivals: t("companyArrivals"),
      outForDelivery: t("outForDelivery"),
      tripsCompleted: t("tripsCompleted"),
      pendingApprovals: t("pendingApprovals"),
      filled: t("filled"),
      empty: t("empty"),
      operationalChecklist: t("operationalChecklist"),
      checklist: [
        { title: t("chk1Title"), desc: t("chk1Desc") },
        { title: t("chk2Title"), desc: t("chk2Desc") },
        { title: t("chk3Title"), desc: t("chk3Desc") },
        { title: t("chk4Title"), desc: t("chk4Desc") },
      ],
    },
  };

  return <GodownDashboardClient data={payload} />;
}
