import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { formatDate, formatCurrency } from "@/lib/utils";
import { PunchWidget } from "@/components/ui/PunchWidget";
import { Truck, Package, DollarSign, ArrowRight, Users, Clock, AlertCircle, AlertTriangle, ShieldAlert, ClipboardCheck, BarChart3, CheckCircle2, Fuel, RotateCcw, Phone } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { checkPermission } from "@/lib/rbac";
import { VehicleInventoryWidget } from "@/components/delivery-boy/VehicleInventoryWidget";
import { PendingEmptyCollectButton } from "@/components/delivery-boy/PendingEmptyCollectButton";
import { getLocalDayBounds, sortCatalogProducts } from "@/lib/stock-accounting";
import { reconcileStaffDay } from "@/lib/cylinder-reconciliation";

export const dynamic = "force-dynamic";

export default async function DeliveryBoyDashboard() {
  const session = await getSession();
  if (!session || session.role !== "DELIVERY_BOY" || !session.agencyId) redirect("/login");
  const agencyId = session.agencyId;
  const t = await getTranslations("deliveryBoy");
  const tCommon = await getTranslations("common");

  const { dayStart: todayStart, dayEnd: todayEnd, dateStr: todayKey } = getLocalDayBounds(new Date());

  // Enforce permission checks
  const [hasDeliveries, hasCustomers] = await Promise.all([
    checkPermission(session.userId, "deliveries", "read"),
    checkPermission(session.userId, "customers", "read"),
  ]);

  const [
    deliveries,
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
  let todayTrip: any = null;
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
      const rawItems = Array.isArray(tr.items) ? (tr.items as any[]) : [];
      for (const it of rawItems) {
        if (!it?.productId) continue;
        const prev = mergedByProduct.get(it.productId);
        mergedByProduct.set(it.productId, {
          productId: it.productId,
          productName: it.productName || prev?.productName || "Cylinder",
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

  const TRIP_STATUS_MAP: Record<string, { label: string; color: string; bg: string }> = {
    LOADED: { label: t("LOADED"), color: "#2563EB", bg: "#EFF6FF" },
    OUT_FOR_DELIVERY: { label: t("OUT_FOR_DELIVERY"), color: "#D97706", bg: "#FFFBEB" },
    RETURNED: { label: t("RETURNED"), color: "#16A34A", bg: "#F0FDF4" },
    PARTIAL_RETURN: { label: t("PARTIAL_RETURN"), color: "#7C3AED", bg: "#F5F3FF" },
  };

  const tripInfo = todayTrip ? TRIP_STATUS_MAP[todayTrip.tripStatus] : null;

  const modules = [
    { label: "Daily Count Request (Optional)", href: "/delivery-boy/delivery-count", icon: <ClipboardCheck className="w-5 h-5" />, desc: "Optional: submit today's cylinder count for approval & godown vehicle filling", color: "#0284C7", bg: "#F0F9FF", allowed: hasDeliveries },
    { label: "Monthly Report", href: "/delivery-boy/monthly-report", icon: <BarChart3 className="w-5 h-5" />, desc: "Monthly delivery requests, vehicle loading & fuel totals", color: "#4F46E5", bg: "#EEF2FF", allowed: hasDeliveries },
    { label: t("myDeliveries"), href: "/delivery-boy/my-deliveries", icon: <Truck className="w-5 h-5" />, desc: t("myDeliveriesDesc"), color: "#2563EB", bg: "#EFF6FF", allowed: hasDeliveries },
    { label: t("deliveryLedger"), href: "/delivery-boy/delivery-ledger", icon: <Package className="w-5 h-5" />, desc: t("deliveryLedgerDesc"), color: "#7C3AED", bg: "#F5F3FF", allowed: hasDeliveries },
    { label: t("creditLedger"), href: "/delivery-boy/credit-ledger", icon: <DollarSign className="w-5 h-5" />, desc: t("creditLedgerDesc"), color: "#16A34A", bg: "#F0FDF4", allowed: hasCustomers },
  ].filter((m) => m.allowed);

  return (
    <div>
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <h1 className="text-[17px] font-semibold tracking-tight" style={{ color: "#18181B" }}>
            {t("myDashboard")}
          </h1>
          <p className="text-[13px] mt-0.5" style={{ color: "#71717A" }}>
            {formatDate(new Date())} — {t("hello")}, {session.name} 👋
          </p>
        </div>
        {hasDeliveries && (
          <Link href="/delivery-boy/my-deliveries" className="btn btn-primary">
            <Plus className="w-3.5 h-3.5" /> {t("addDelivery")}
          </Link>
        )}
      </div>

      {/* Punch In/Out */}
      <PunchWidget />

      {/* Main Content Area */}
      {modules.length > 0 ? (
        <>
          {/* Live Vehicle Inventory Tracing */}
          {hasDeliveries && (
            <VehicleInventoryWidget
              assignedVehicle={assignedVehicle}
              todayTrip={todayTrip as any}
              todayCountRequest={todayCountRequest as any}
              totalDeliveredToday={totalDelivered}
              reconciliation={reconciliation}
              dateKey={todayKey}
            />
          )}

          {/* Today's Delivery Count / Vehicle Load Request Card */}
          {hasDeliveries && (
            <div className="rounded-xl p-4 mb-5 border bg-white border-zinc-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-blue-50 text-blue-600 shrink-0">
                  <ClipboardCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-[13px] font-semibold text-zinc-900">Today&apos;s Vehicle Load Request (Optional)</p>
                    {todayCountRequest ? (
                      todayCountRequest.status === "PENDING" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                          <Clock className="w-3 h-3" /> Awaiting Admin Approval
                        </span>
                      ) : todayCountRequest.status === "APPROVED" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 border border-blue-200">
                          <CheckCircle2 className="w-3 h-3" /> Approved • Ready for Godown Loading
                        </span>
                      ) : todayCountRequest.status === "FULFILLED" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <Truck className="w-3 h-3" /> Vehicle Loaded ({todayCountRequest.totalLoaded} cyl)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200">
                          Rejected
                        </span>
                      )
                    ) : (
                      <span className="text-[11px] text-zinc-500 bg-zinc-100 px-2 py-0.5 rounded-full">
                        Optional · Not requested
                      </span>
                    )}
                  </div>
                  <p className="text-[12px] text-zinc-500 mt-0.5">
                    {todayCountRequest
                      ? `${todayCountRequests.length} request(s) today · Latest Trip #${todayCountRequest.tripNumber || 1}: ${todayCountRequest.totalRequested} cylinders. ${
                          todayCountRequest.fulfilledBy ? `Loaded by ${todayCountRequest.fulfilledBy.name}.` : ""
                        }`
                      : "Daily count request is optional (not compulsory). Submit a count request if you need Godown loading approval, or record deliveries directly."}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <Link
                  href="/delivery-boy/delivery-count"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition"
                >
                  {todayCountRequest ? "View Request Status" : "Request Today's Load (Optional)"}
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          )}

          {/* KPI Cards */}
          {hasDeliveries && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-5">
              {[
                {
                  label: t("deliveredToday"),
                  val: totalDelivered,
                  unit: "cylinders",
                  color: "#2563EB",
                  bg: "#EFF6FF",
                  icon: <Package className="w-4 h-4" />,
                },
                {
                  label: t("cashCollected"),
                  val: formatCurrency(totalCash),
                  unit: tCommon("today").toLowerCase(),
                  color: "#16A34A",
                  bg: "#F0FDF4",
                  icon: <DollarSign className="w-4 h-4" />,
                },
                {
                  label: "Pending Cylinders",
                  val: totalPendingToday,
                  unit:
                    totalOpenEmptyPendingQty > totalPendingToday
                      ? `${totalOpenEmptyPendingQty} total open empty`
                      : "customer empty / undelivered",
                  color: totalPendingToday > 0 || totalOpenEmptyPendingQty > 0 ? "#D97706" : "#16A34A",
                  bg: totalPendingToday > 0 || totalOpenEmptyPendingQty > 0 ? "#FFFBEB" : "#F0FDF4",
                  icon: <Clock className="w-4 h-4" />,
                },
                {
                  label: "Short Cylinders",
                  val: !reconciliation.hasReturnedTripOrClosing
                    ? "—"
                    : totalShortToday > 0
                    ? totalShortToday
                    : totalShortToday < 0
                    ? `+${Math.abs(totalShortToday)}`
                    : 0,
                  unit: !reconciliation.hasReturnedTripOrClosing
                    ? "calculated on return"
                    : totalShortToday > 0
                    ? "missing / unaccounted"
                    : totalShortToday < 0
                    ? "surplus returned"
                    : "sheet balanced",
                  color:
                    totalShortToday > 0
                      ? "#DC2626"
                      : totalShortToday < 0
                      ? "#4F46E5"
                      : "#16A34A",
                  bg:
                    totalShortToday > 0
                      ? "#FEF2F2"
                      : totalShortToday < 0
                      ? "#EEF2FF"
                      : "#F0FDF4",
                  icon: <AlertTriangle className="w-4 h-4" />,
                },
                {
                  label: t("customersVisited"),
                  val: deliveries.length,
                  unit: tCommon("today").toLowerCase(),
                  color: "#7C3AED",
                  bg: "#F5F3FF",
                  icon: <Users className="w-4 h-4" />,
                },
              ].map((s) => (
                <div key={s.label} className="rounded-lg p-4" style={{ background: "#fff", border: "1px solid #E4E4E7", boxShadow: "0 1px 2px rgba(0,0,0,0.04)" }}>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-[11px] font-medium uppercase tracking-wide" style={{ color: "#71717A" }}>{s.label}</p>
                    <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style={{ background: s.bg, color: s.color }}>{s.icon}</div>
                  </div>
                  <p className="text-[22px] font-bold leading-none mb-1" style={{ color: s.color }}>{s.val}</p>
                  <p className="text-[11px]" style={{ color: "#A1A1AA" }}>{s.unit}</p>
                </div>
              ))}
            </div>
          )}

          {/* Short Cylinder & Open Pending Cylinders Manage Sheet Panel */}
          {hasDeliveries && (totalShortToday !== 0 || openPendingEmptyRecords.length > 0 || reconciliation.products.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
              {/* Cylinder Sheet & Short Summary */}
              <div className={`rounded-xl border bg-white p-4 shadow-xs space-y-3 ${totalShortToday > 0 ? "border-rose-300 ring-1 ring-rose-100" : "border-zinc-200"}`}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${totalShortToday > 0 ? "bg-rose-100 text-rose-600" : "bg-indigo-50 text-indigo-600"}`}>
                      <ClipboardCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-zinc-900">
                        Short Cylinder &amp; Sheet Status
                      </h3>
                      <p className="text-[11px] text-zinc-500">
                        Loaded ({reconciliation.loadedQty}) vs Unsold ({reconciliation.unsoldReturnedQty}) + Empties ({reconciliation.emptyReturnedQty}) + Cust Pending ({reconciliation.customerEmptyPendingQty})
                      </p>
                    </div>
                  </div>
                  <Link
                    href={`/delivery-boy/cylinder-closing?date=${encodeURIComponent(todayKey)}`}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold transition ${
                      totalShortToday > 0
                        ? "bg-rose-600 hover:bg-rose-700 text-white"
                        : "bg-indigo-600 hover:bg-indigo-700 text-white"
                    }`}
                  >
                    Manage Sheet <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>

                {reconciliation.products.length === 0 ? (
                  <p className="text-xs text-zinc-400 py-2">No vehicle cylinder sheet entries recorded today.</p>
                ) : (
                  <div className="overflow-x-auto border border-zinc-100 rounded-lg">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead>
                        <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 font-bold uppercase text-[10px]">
                          <th className="py-2 px-2.5">Product</th>
                          <th className="py-2 px-2 text-center">Load</th>
                          <th className="py-2 px-2 text-center">Deliv</th>
                          <th className="py-2 px-2 text-center">Full Ret</th>
                          <th className="py-2 px-2 text-center">Empty Ret</th>
                          <th className="py-2 px-2 text-center">Pending</th>
                          <th className="py-2 px-2 text-center">Short</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {reconciliation.products.map((p) => (
                          <tr key={p.productId} className={p.shortQty > 0 ? "bg-rose-50/40" : ""}>
                            <td className="py-2 px-2.5 font-bold text-zinc-900">{p.productName}</td>
                            <td className="py-2 px-2 text-center font-semibold text-blue-700">{p.loadedQty}</td>
                            <td className="py-2 px-2 text-center font-semibold text-emerald-700">{p.deliveredQty}</td>
                            <td className="py-2 px-2 text-center font-semibold text-sky-700">{p.unsoldReturnedQty}</td>
                            <td className="py-2 px-2 text-center font-semibold text-purple-700">{p.emptyReturnedQty}</td>
                            <td className="py-2 px-2 text-center font-semibold text-amber-700">{p.customerEmptyPendingQty}</td>
                            <td className="py-2 px-2 text-center">
                              {!reconciliation.hasReturnedTripOrClosing ? (
                                <span className="text-zinc-400">—</span>
                              ) : p.shortQty > 0 ? (
                                <span className="px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 font-extrabold">
                                  -{p.shortQty}
                                </span>
                              ) : p.shortQty < 0 ? (
                                <span className="px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-bold">
                                  +{Math.abs(p.shortQty)}
                                </span>
                              ) : (
                                <span className="text-emerald-600 font-bold">0</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Open Customer Pending Empty Cylinders */}
              <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${openPendingEmptyRecords.length > 0 ? "bg-amber-100 text-amber-700" : "bg-emerald-50 text-emerald-600"}`}>
                      <RotateCcw className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-zinc-900">
                        Customer Pending Empty Cylinders ({totalOpenEmptyPendingQty})
                      </h3>
                      <p className="text-[11px] text-zinc-500">
                        Collect empty cylinders owed by customers to clear your pending balance
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/delivery-boy/my-deliveries"
                    className="text-[11px] font-bold text-blue-600 hover:underline flex items-center gap-1"
                  >
                    My Deliveries <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>

                {openPendingEmptyRecords.length === 0 ? (
                  <div className="py-5 text-center text-xs text-emerald-700 bg-emerald-50/50 rounded-lg border border-emerald-100">
                    <CheckCircle2 className="w-5 h-5 mx-auto mb-1 text-emerald-600" />
                    All customer empty cylinders collected — 0 pending!
                  </div>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {openPendingEmptyRecords.slice(0, 10).map((d) => (
                      <div
                        key={`open-pend-${d.id}`}
                        className="p-2.5 rounded-lg border border-amber-200 bg-amber-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-zinc-900 truncate">{d.customer.name}</span>
                            {d.emptyPendingQty > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                {d.emptyPendingQty} Empty Due
                              </span>
                            )}
                            {d.pendingQty > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-800">
                                {d.pendingQty} Undelivered
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-zinc-500 mt-0.5 flex-wrap">
                            <span>{d.product.name}</span>
                            <span>· Del: {d.deliveredQty} / Ret: {d.returnedQty}</span>
                            <span>· {formatDate(d.date)}</span>
                            {d.customer.phone && (
                              <a href={`tel:${d.customer.phone}`} className="inline-flex items-center gap-0.5 text-blue-600 hover:underline">
                                <Phone className="w-2.5 h-2.5" /> {d.customer.phone}
                              </a>
                            )}
                          </div>
                        </div>
                        {d.emptyPendingQty > 0 && (
                          <div className="shrink-0">
                            <PendingEmptyCollectButton
                              deliveryId={d.id}
                              customerName={d.customer.name}
                              pendingEmptyQty={d.emptyPendingQty}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Today's deliveries table */}
          {hasDeliveries && deliveries.length > 0 && (
            <div className="rounded-lg overflow-hidden mb-4" style={{ background: "#fff", border: "1px solid #E4E4E7", boxShadow: "0 1px 2px rgba(0,0,0,0.04)" }}>
              <div className="flex items-center justify-between px-5 py-3.5" style={{ borderBottom: "1px solid #E4E4E7" }}>
                <p className="text-[13px] font-semibold" style={{ color: "#18181B" }}>{t("todayDeliveries")}</p>
                <Link href="/delivery-boy/my-deliveries" className="flex items-center gap-1 text-[12px] font-medium" style={{ color: "#2563EB" }}>
                  {tCommon("viewAll")} <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
              {/* Mobile Vertical Cards (< 768px) */}
              <div className="block md:hidden divide-y divide-zinc-200 dark:divide-zinc-800">
                {deliveries.slice(0, 6).map((d) => {
                  const cashVal = d.cashCollected + (d.paymentMode === "PARTIAL" && d.customer.type === "DOMESTIC" ? (d.creditAmount ?? 0) : 0);
                  const emptyPend = Math.max(0, (d.deliveredQty || 0) - (d.returnedQty || 0));
                  const hasPend = emptyPend > 0 || d.pendingQty > 0;
                  return (
                    <div key={`mob-del-${d.id}`} className="p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">{d.customer.name}</p>
                          <p className="text-[11px] text-zinc-400">{d.customer.phone}</p>
                        </div>
                        {hasPend
                          ? <span className="badge badge-pending shrink-0">{emptyPend > 0 ? `${emptyPend} Empty Due` : t("pending")}</span>
                          : <span className="badge badge-approved shrink-0">{t("done")}</span>}
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-xs">
                        <div>
                          <p className="text-[10px] uppercase text-zinc-400">{t("product")}</p>
                          <p className="text-zinc-700 dark:text-zinc-300 truncate">{d.product.name}</p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase text-zinc-400">Del / Emp</p>
                          <p className="font-bold text-blue-600">{d.deliveredQty} / {d.returnedQty}</p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase text-zinc-400">{t("pending")}</p>
                          <p className={`font-bold ${hasPend ? "text-amber-600" : "text-zinc-400"}`}>{emptyPend + d.pendingQty || "—"}</p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase text-zinc-400">{t("cash")}</p>
                          <p className="font-semibold text-emerald-600">{formatCurrency(cashVal)}</p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
              <table className="table">
                <thead><tr>
                  <th>{t("customer")}</th><th>{t("product")}</th>
                  <th className="text-center">{t("qty")}</th>
                  <th className="text-center">Empties</th>
                  <th className="text-center">{t("pending")}</th>
                  <th className="text-right">{t("cash")}</th><th className="text-center">{t("status")}</th>
                </tr></thead>
                <tbody>
                  {deliveries.slice(0, 6).map((d) => {
                    const emptyPend = Math.max(0, (d.deliveredQty || 0) - (d.returnedQty || 0));
                    const totalRowPend = emptyPend + (d.pendingQty || 0);
                    return (
                    <tr key={d.id}>
                      <td>
                        <p className="font-medium text-[13px]" style={{ color: "#18181B" }}>{d.customer.name}</p>
                        <p className="text-[11px]" style={{ color: "#A1A1AA" }}>{d.customer.phone}</p>
                      </td>
                      <td className="muted text-[12px]">{d.product.name}</td>
                      <td className="text-center font-bold" style={{ color: "#2563EB" }}>{d.deliveredQty}</td>
                      <td className="text-center font-semibold" style={{ color: "#7C3AED" }}>{d.returnedQty}</td>
                      <td className="text-center font-medium" style={{ color: totalRowPend > 0 ? "#D97706" : "#A1A1AA" }}>
                        {totalRowPend > 0 ? totalRowPend : "—"}
                      </td>
                      <td className="text-right font-semibold" style={{ color: "#16A34A" }}>
                        {formatCurrency(
                          d.cashCollected + (d.paymentMode === "PARTIAL" && d.customer.type === "DOMESTIC" ? (d.creditAmount ?? 0) : 0)
                        )}
                      </td>
                      <td className="text-center">
                        {totalRowPend > 0
                          ? <span className="badge badge-pending">{emptyPend > 0 ? `${emptyPend} Empty Due` : t("pending")}</span>
                          : <span className="badge badge-approved">{t("done")}</span>}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </div>
          )}

          {/* Module links */}
          <div className="grid sm:grid-cols-3 gap-3">
            {modules.map((m) => (
              <Link key={m.href} href={m.href}
                className="rounded-lg p-4 transition-colors hover:bg-zinc-50 group"
                style={{ background: "#fff", border: "1px solid #E4E4E7", boxShadow: "0 1px 2px rgba(0,0,0,0.04)" }}>
                <div className="w-9 h-9 rounded-lg flex items-center justify-center mb-3" style={{ background: m.bg, color: m.color }}>{m.icon}</div>
                <p className="text-[14px] font-semibold mb-1" style={{ color: "#18181B" }}>{m.label}</p>
                <p className="text-[12px] mb-3" style={{ color: "#A1A1AA" }}>{m.desc}</p>
                <div className="flex items-center gap-1 text-[12px] font-medium" style={{ color: m.color }}>
                  {t("open")} <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                </div>
              </Link>
            ))}
          </div>
        </>
      ) : (
        <div className="card p-6 flex items-center gap-3.5 bg-zinc-50 border border-zinc-200 rounded-lg">
          <ShieldAlert className="w-5 h-5 text-zinc-400 flex-shrink-0" />
          <div className="text-[13px] text-zinc-500">
            You do not have access to any delivery features. Please contact your agency administrator to update your role permissions.
          </div>
        </div>
      )}
    </div>
  );
}

function Plus({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
    </svg>
  );
}
