import { getActiveStageValues, type CylinderClosingStatusType } from "@/lib/cylinder-closing-helpers";

export interface ReconcileTripInput {
  id: string;
  vehicleId: string;
  tripNumber: number;
  tripStatus: string;
  cylindersLoaded: number;
  cylindersReturned: number;
  cylindersDelivered: number; // Note: VehicleTripLog stores emptyReturned total in cylindersDelivered
  items: unknown;
  departureTime?: Date | string | null;
  returnTime?: Date | string | null;
  vehicle?: {
    id: string;
    vehicleNo: string;
    vehicleName: string;
    vehicleType?: string;
    assignedToId: string | null;
    assignedTo?: { id: string; name: string; phone?: string | null } | null;
  } | null;
  recordedById?: string | null;
}

export interface ReconcileClosingInput {
  id: string;
  deliveryBoyId: string;
  vehicleId: string | null;
  tripNumber: number;
  tripLogId: string | null;
  tripLogIds: unknown;
  status: CylinderClosingStatusType | string;
  syncedToTripLogs: boolean;
  totalLoaded: number;
  totalDelivered: number;
  totalPending: number;
  totalFilledReturned: number;
  totalEmptyReturned: number;
  totalDamaged: number;
  filledVariance: number;
  emptyVariance: number;
  items: Array<{
    productId: string;
    productName: string;
    loadedQty: number;
    deliveredQty: number;
    pendingQty: number;
    expectedEmptyQty: number;
    filledReturnQty: number;
    emptyReturnQty: number;
    damagedQty: number;
    verifiedFilledQty: number;
    verifiedEmptyQty: number;
    verifiedDamagedQty: number;
    finalFilledQty: number;
    finalEmptyQty: number;
    finalDamagedQty: number;
  }>;
}

export interface ReconcileDeliveryInput {
  id: string;
  deliveredById: string;
  productId: string;
  productName?: string | null;
  product?: { id?: string; name: string } | null;
  deliveredQty: number;
  returnedQty: number;
  pendingQty: number;
  status?: string;
  tripLogId?: string | null;
}

export interface ReconcileCountReqInput {
  id: string;
  requestedById: string;
  tripNumber: number;
  tripLogId: string | null;
  totalLoaded: number | null;
  totalRequested: number;
  fulfilledItems: unknown;
}

export interface ProductReconciliation {
  productId: string;
  productName: string;
  loadedQty: number;
  deliveredQty: number;
  unsoldReturnedQty: number;
  emptyReturnedQty: number;
  damagedQty: number;
  customerEmptyPendingQty: number; // deliveredQty - returnedQty (cylinders kept by customers)
  bookingPendingQty: number; // DeliveryRecord.pendingQty (bookings not yet delivered)
  expectedEmptyQty: number; // empties collected from customers (DeliveryRecord.returnedQty)
  remainingInTruckQty: number; // only while trip is active (OUT_FOR_DELIVERY / LOADED)
  filledShortQty: number; // loaded - (delivered + unsoldReturned + damaged) when returned/submitted
  emptyShortQty: number; // max(0, expectedEmpty - emptyReturned) when returned/submitted
  shortQty: number; // loaded - (unsoldReturned + emptyReturned + customerEmptyPending + damaged) when returned/submitted
  status: "ACTIVE" | "BALANCED" | "SHORT" | "SURPLUS";
}

export interface StaffReconciliationSummary {
  staffId: string;
  loadedQty: number;
  deliveredQty: number;
  unsoldReturnedQty: number;
  emptyReturnedQty: number;
  damagedQty: number;
  customerEmptyPendingQty: number;
  bookingPendingQty: number;
  expectedEmptyQty: number;
  remainingInTruckQty: number;
  filledShortQty: number;
  emptyShortQty: number;
  shortQty: number;
  hasReturnedTripOrClosing: boolean;
  closingStatus: string | null;
  products: ProductReconciliation[];
}

export function parseTripItemsList(rawItems: unknown): any[] {
  if (typeof rawItems === "string") {
    try {
      const parsed = JSON.parse(rawItems);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return Array.isArray(rawItems) ? (rawItems as any[]) : [];
}

/**
 * Reconciles a single staff member's trips, count requests, deliveries, and cylinder closings for a day.
 * Produces identical Short Cylinder, Customer Pending Empty, and Remaining numbers across Dashboard,
 * Daily Sheet, and Stock Register.
 */
export function reconcileStaffDay(params: {
  staffId: string;
  trips: ReconcileTripInput[];
  countRequests: ReconcileCountReqInput[];
  deliveries: ReconcileDeliveryInput[];
  closings: ReconcileClosingInput[];
  fallbackProduct?: { id: string; name: string } | null;
  productNameById?: Map<string, string>;
}): StaffReconciliationSummary {
  const bucket = new Map<
    string,
    {
      productId: string;
      productName: string;
      loadedQty: number;
      tripUnsoldReturned: number;
      tripEmptyReturned: number;
      hasTripReturn: boolean;
      deliveredQty: number;
      deliveryEmptiesCollected: number;
      customerEmptyPendingQty: number;
      bookingPendingQty: number;
      closingLoadedQty: number;
      closingDeliveredQty: number;
      closingUnsoldReturned: number;
      closingEmptyReturned: number;
      closingDamaged: number;
      hasClosingData: boolean;
    }
  >();

  const ensure = (pid: string, name?: string) => {
    const resolvedName = name || params.productNameById?.get(pid) || "Cylinder";
    if (!bucket.has(pid)) {
      bucket.set(pid, {
        productId: pid,
        productName: resolvedName,
        loadedQty: 0,
        tripUnsoldReturned: 0,
        tripEmptyReturned: 0,
        hasTripReturn: false,
        deliveredQty: 0,
        deliveryEmptiesCollected: 0,
        customerEmptyPendingQty: 0,
        bookingPendingQty: 0,
        closingLoadedQty: 0,
        closingDeliveredQty: 0,
        closingUnsoldReturned: 0,
        closingEmptyReturned: 0,
        closingDamaged: 0,
        hasClosingData: false,
      });
    } else if (name && bucket.get(pid)!.productName === "Cylinder") {
      bucket.get(pid)!.productName = name;
    }
    return bucket.get(pid)!;
  };

  let anyTripReturned = false;
  let anyActiveTrip = false;

  if (params.trips.length > 0) {
    for (const tr of params.trips) {
      const isRet = tr.tripStatus === "RETURNED" || tr.tripStatus === "PARTIAL_RETURN";
      if (isRet) anyTripReturned = true;
      else anyActiveTrip = true;

      const tItems = parseTripItemsList(tr.items);
      if (tItems.length > 0) {
        for (const it of tItems) {
          if (!it?.productId) continue;
          const b = ensure(it.productId, it.productName);
          b.loadedQty += Number(it.loaded) || 0;
          if (isRet) {
            b.hasTripReturn = true;
            b.tripUnsoldReturned += Number(it.unsoldReturned) || 0;
            b.tripEmptyReturned += Number(it.emptyReturned) || 0;
          }
        }
      } else if ((tr.cylindersLoaded || 0) > 0 && params.fallbackProduct) {
        const b = ensure(params.fallbackProduct.id, params.fallbackProduct.name);
        b.loadedQty += Number(tr.cylindersLoaded) || 0;
        if (isRet) {
          b.hasTripReturn = true;
          b.tripUnsoldReturned += Number(tr.cylindersReturned) || 0;
          b.tripEmptyReturned += Number(tr.cylindersDelivered) || 0;
        }
      }
    }
  } else if (params.countRequests.length > 0) {
    for (const req of params.countRequests) {
      const fItems = parseTripItemsList(req.fulfilledItems);
      if (fItems.length > 0) {
        for (const it of fItems) {
          if (!it?.productId) continue;
          const b = ensure(it.productId, it.productName);
          b.loadedQty += Number(it.loadedQty) || 0;
        }
      } else if ((req.totalLoaded || req.totalRequested || 0) > 0 && params.fallbackProduct) {
        const b = ensure(params.fallbackProduct.id, params.fallbackProduct.name);
        b.loadedQty += Number(req.totalLoaded || req.totalRequested) || 0;
      }
    }
  }

  // Delivery records (real customer drops + empties collected + customer empty pending)
  for (const d of params.deliveries) {
    if (d.status && d.status !== "DELIVERED" && d.status !== "PENDING") continue;
    const b = ensure(d.productId, d.product?.name || d.productName || undefined);
    const delQty = Number(d.deliveredQty) || 0;
    const retQty = Number(d.returnedQty) || 0;
    const pendBook = Number(d.pendingQty) || 0;
    b.deliveredQty += delQty;
    b.deliveryEmptiesCollected += retQty;
    b.bookingPendingQty += pendBook;
    if (delQty > retQty) {
      b.customerEmptyPendingQty += delQty - retQty;
    }
  }

  // Cylinder Closings (authoritative when submitted/verified/confirmed, especially for damagedQty)
  const submittedClosings = params.closings.filter(
    (c) => c.status !== "PENDING" || c.items.length > 0
  );
  let latestClosingStatus: string | null = null;
  if (params.closings.length > 0) {
    latestClosingStatus = params.closings[params.closings.length - 1].status;
  }

  for (const cl of submittedClosings) {
    if (cl.status === "PENDING") continue;
    for (const it of cl.items) {
      const active = getActiveStageValues(it, cl.status);
      const b = ensure(it.productId, it.productName);
      b.hasClosingData = true;
      b.closingLoadedQty += Number(it.loadedQty) || 0;
      b.closingDeliveredQty += Number(it.deliveredQty) || 0;
      b.closingUnsoldReturned += active.filled;
      b.closingEmptyReturned += active.empty;
      b.closingDamaged += active.damaged;
    }
  }

  const hasClosingSubmitted = submittedClosings.some((c) => c.status !== "PENDING");
  const hasReturnedTripOrClosing = anyTripReturned || hasClosingSubmitted;
  // Treat route as finished if any trip returned (and no active trip left) or closing submitted
  const isFinalized = hasReturnedTripOrClosing && (!anyActiveTrip || hasClosingSubmitted);

  const products: ProductReconciliation[] = [];
  for (const b of bucket.values()) {
    const loadedQty = b.loadedQty > 0 ? b.loadedQty : b.closingLoadedQty;
    const deliveredQty = b.deliveredQty > 0 ? b.deliveredQty : b.closingDeliveredQty;

    const unsoldReturnedQty = b.hasClosingData
      ? b.closingUnsoldReturned
      : b.tripUnsoldReturned;
    const damagedQty = b.hasClosingData ? b.closingDamaged : 0;

    // For empty returns to godown:
    // - If a CylinderClosing is submitted/verified/confirmed, use its active empty return count.
    // - Else if VehicleTripLog has RETURNED/PARTIAL_RETURN, use trip's emptyReturned.
    // - Else while still on delivery route, show empties collected from customers so far.
    const emptyReturnedQty = b.hasClosingData
      ? b.closingEmptyReturned
      : b.hasTripReturn
      ? b.tripEmptyReturned
      : b.deliveryEmptiesCollected;

    const expectedEmptyQty = b.deliveryEmptiesCollected;
    const customerEmptyPendingQty = b.customerEmptyPendingQty;
    const bookingPendingQty = b.bookingPendingQty;

    const remainingInTruckQty = isFinalized
      ? 0
      : Math.max(0, loadedQty - deliveredQty - unsoldReturnedQty - damagedQty);

    const rawFilledDiff = loadedQty - (deliveredQty + unsoldReturnedQty + damagedQty);
    const filledShortQty = isFinalized ? Math.max(0, rawFilledDiff) : 0;

    const emptyShortQty = isFinalized
      ? Math.max(0, expectedEmptyQty - emptyReturnedQty)
      : 0;

    // Net unaccounted cylinders: Loaded - (Unsold Full Returned + Empty Returned + Customer Pending Empty + Damaged)
    const rawTotalDiff =
      loadedQty - (unsoldReturnedQty + emptyReturnedQty + customerEmptyPendingQty + damagedQty);
    const shortQty = isFinalized ? rawTotalDiff : 0;

    let status: ProductReconciliation["status"] = "ACTIVE";
    if (isFinalized) {
      if (shortQty > 0) status = "SHORT";
      else if (shortQty < 0) status = "SURPLUS";
      else status = "BALANCED";
    }

    if (
      loadedQty > 0 ||
      deliveredQty > 0 ||
      unsoldReturnedQty > 0 ||
      emptyReturnedQty > 0 ||
      customerEmptyPendingQty > 0 ||
      bookingPendingQty > 0 ||
      damagedQty > 0
    ) {
      products.push({
        productId: b.productId,
        productName: b.productName,
        loadedQty,
        deliveredQty,
        unsoldReturnedQty,
        emptyReturnedQty,
        damagedQty,
        customerEmptyPendingQty,
        bookingPendingQty,
        expectedEmptyQty,
        remainingInTruckQty,
        filledShortQty,
        emptyShortQty,
        shortQty,
        status,
      });
    }
  }

  const sum = <K extends keyof ProductReconciliation>(k: K) =>
    products.reduce((acc, p) => acc + (Number(p[k]) || 0), 0);

  return {
    staffId: params.staffId,
    loadedQty: sum("loadedQty"),
    deliveredQty: sum("deliveredQty"),
    unsoldReturnedQty: sum("unsoldReturnedQty"),
    emptyReturnedQty: sum("emptyReturnedQty"),
    damagedQty: sum("damagedQty"),
    customerEmptyPendingQty: sum("customerEmptyPendingQty"),
    bookingPendingQty: sum("bookingPendingQty"),
    expectedEmptyQty: sum("expectedEmptyQty"),
    remainingInTruckQty: sum("remainingInTruckQty"),
    filledShortQty: sum("filledShortQty"),
    emptyShortQty: sum("emptyShortQty"),
    shortQty: sum("shortQty"),
    hasReturnedTripOrClosing: isFinalized,
    closingStatus: latestClosingStatus,
    products,
  };
}

