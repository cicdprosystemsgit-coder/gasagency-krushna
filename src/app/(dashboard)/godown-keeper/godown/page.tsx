import { requirePageAccess } from "@/lib/server/guard";
import { getSessionWithFeatures, requireFeature } from "@/lib/feature-gate";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { Warehouse } from "lucide-react";
import { GodownTabsContainer } from "@/app/(dashboard)/admin/godown/GodownTabsContainer";
import { CylinderLoader } from "@/components/ui/CylinderLoader";
import { checkPermission } from "@/lib/rbac";
import { getAgencyLiveStockSummary, getLocalDayBounds, sortCatalogProducts } from "@/lib/stock-accounting";
import { getPendingReturnClosingsForGodown } from "@/app/actions/cylinder-closing";
import { getGodownDayEndContext } from "@/app/actions/godown-day-end";

export const dynamic = "force-dynamic";

interface PageProps {
  searchParams?: Promise<{ date?: string }>;
}

export default async function GodownKeeperGodownPage({ searchParams }: PageProps) {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("godown");
  const session = await getSessionWithFeatures();
  if (!session || session.role !== "GODOWN_KEEPER") redirect("/login");
  requireFeature(session, "godown");

  const isAllowed = await checkPermission(session.userId, "godown", "read");
  if (!isAllowed) redirect("/godown-keeper");

  const params = (await searchParams) || {};
  const selectedDate = params.date || getLocalDayBounds(new Date()).dateStr;
  const { dayStart: dateStart, dayEnd: dateEnd } = getLocalDayBounds(selectedDate);

  const [
    records,
    totals,
    deliveryVehicles,
    deliveryBoys,
    todayTripLogs,
    rawCylinderTypes,
    todayMovements,
    deliveryRequests,
    rawAllProducts,
    deletedRecords,
    deletedTripLogs,
    liveStockSummary,
    pendingReturnClosings,
    godownDayEndRes,
  ] = await Promise.all([
    prisma.godownRecord.findMany({
      where: {
        agencyId: session.agencyId!,
        isDeleted: false,
        entryDate: { gte: dateStart, lte: dateEnd },
      },
      orderBy: { entryDate: "desc" },
      include: { submittedBy: { select: { name: true } } },
    }),
    prisma.godownRecord.aggregate({
      _sum: { filledCylindersReceived: true, emptyCylindersReturned: true },
      where: {
        agencyId: session.agencyId!,
        isDeleted: false,
        status: "APPROVED",
      },
    }),
    prisma.deliveryVehicle.findMany({
      where: { agencyId: session.agencyId! },
      orderBy: { createdAt: "desc" },
      include: { assignedTo: { select: { id: true, name: true } } },
    }),
    prisma.user.findMany({
      where: { agencyId: session.agencyId!, role: "DELIVERY_BOY", isActive: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.vehicleTripLog.findMany({
      where: { agencyId: session.agencyId!, isDeleted: false, date: { gte: dateStart, lte: dateEnd } },
      orderBy: { createdAt: "desc" },
      include: {
        vehicle: { select: { vehicleNo: true, vehicleName: true, assignedTo: { select: { name: true } } } },
        recordedBy: { select: { name: true } },
      },
    }),
    prisma.product.findMany({
      where: { agencyId: session.agencyId!, isCylinder: true, isActive: true, isDeleted: false },
      select: { id: true, name: true, sortOrder: true },
    }),
    prisma.godownInventory.findMany({
      where: { agencyId: session.agencyId!, date: { gte: dateStart, lte: dateEnd } },
      orderBy: { date: "desc" },
      include: {
        product: { select: { name: true } },
        recordedBy: { select: { name: true } },
      },
    }),
    prisma.deliveryCountRequest.findMany({
      where: {
        agencyId: session.agencyId!,
        status: { in: ["APPROVED", "FULFILLED", "PENDING"] },
      },
      orderBy: { date: "desc" },
      take: 100,
      include: {
        requestedBy: {
          select: {
            id: true,
            name: true,
            phone: true,
            assignedVehicle: {
              select: { id: true, vehicleNo: true, vehicleName: true, vehicleType: true },
            },
          },
        },
        reviewedBy: { select: { name: true } },
        fulfilledBy: { select: { name: true } },
      },
    }),
    prisma.product.findMany({
      where: { agencyId: session.agencyId!, isActive: true, isDeleted: false },
      select: { id: true, name: true, isCylinder: true, sortOrder: true },
    }),
    prisma.godownRecord.findMany({
      where: {
        agencyId: session.agencyId!,
        isDeleted: true,
      },
      orderBy: { deletedAt: "desc" },
      include: { submittedBy: { select: { name: true } } },
    }),
    prisma.vehicleTripLog.findMany({
      where: {
        agencyId: session.agencyId!,
        isDeleted: true,
      },
      orderBy: { deletedAt: "desc" },
      include: {
        vehicle: { select: { vehicleNo: true, vehicleName: true, assignedTo: { select: { name: true } } } },
        recordedBy: { select: { name: true } },
      },
    }),
    // Unified live godown filled & empty stock (as of selectedDate end)
    getAgencyLiveStockSummary(session.agencyId!, dateEnd),
    getPendingReturnClosingsForGodown(session.agencyId!, selectedDate),
    getGodownDayEndContext(selectedDate),
  ]);

  const cylinderTypes = sortCatalogProducts(rawCylinderTypes);
  const allProducts = sortCatalogProducts(rawAllProducts);

  const stockMap: Record<string, { officeStock: number; godownStock: number; godownEmpty?: number }> = {};
  for (const row of liveStockSummary.products) {
    stockMap[row.productId] = {
      officeStock: row.officeStock,
      godownStock: row.godownFilled,
      godownEmpty: row.godownEmpty,
    };
  }
  const liveGodownStocks = liveStockSummary.products.filter((p) => p.isCylinder);

  const serializedRequests = deliveryRequests.map((r) => ({
    id: r.id,
    date: r.date.toISOString(),
    items: r.items as Array<{ productId: string; productName: string; requestedQty: number }>,
    totalRequested: r.totalRequested,
    notes: r.notes,
    status: r.status,
    reviewNote: r.reviewNote,
    reviewedBy: r.reviewedBy?.name || null,
    reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
    fulfilledItems: r.fulfilledItems
      ? (r.fulfilledItems as Array<{ productId: string; productName: string; loadedQty: number }>)
      : null,
    totalLoaded: r.totalLoaded,
    fuelLitres: r.fuelLitres,
    fuelAmount: r.fuelAmount,
    fuelType: r.fuelType,
    fulfilledBy: r.fulfilledBy?.name || null,
    fulfilledAt: r.fulfilledAt ? r.fulfilledAt.toISOString() : null,
    godownNotes: r.godownNotes,
    tripNumber: r.tripNumber ?? 1,
    isDirectFill: !!r.isDirectFill,
    tripLogId: r.tripLogId ?? null,
    createdAt: r.createdAt.toISOString(),
    deliveryBoy: {
      id: r.requestedBy.id,
      name: r.requestedBy.name,
      phone: r.requestedBy.phone,
      vehicle: r.requestedBy.assignedVehicle || null,
    },
  }));

  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-24">
          <CylinderLoader size="lg" message="Loading Godown Stock" subtitle="Calculating cylinder inventory and vehicle dispatches..." />
        </div>
      }
    >
      <div>
        <PageHeader
          title="Godown Management"
          subtitle="Track company supply vehicles, manage internal delivery fleet, and view live GPS tracking"
          icon={<Warehouse className="w-5 h-5 text-blue-600" />}
        />

        <GodownTabsContainer
          initialRecords={records}
          initialDeletedRecords={deletedRecords}
          totalFilled={totals._sum.filledCylindersReceived ?? 0}
          totalEmpty={totals._sum.emptyCylindersReturned ?? 0}
          deliveryVehicles={deliveryVehicles}
          deliveryBoys={deliveryBoys}
          todayTripLogs={todayTripLogs}
          initialDeletedTripLogs={deletedTripLogs}
          cylinderTypes={cylinderTypes}
          isAdmin={false}
          userId={session.userId}
          userRole={session.role}
          mapRecords={records}
          mapTrips={todayTripLogs}
          mapMovements={todayMovements}
          selectedDate={selectedDate}
          deliveryRequests={serializedRequests}
          products={allProducts}
          stockMap={stockMap}
          liveGodownStocks={liveGodownStocks}
          pendingReturnClosings={pendingReturnClosings}
          godownDayEndContext={godownDayEndRes.data ?? null}
        />
      </div>
    </Suspense>
  );
}