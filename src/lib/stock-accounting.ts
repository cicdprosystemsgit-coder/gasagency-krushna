import { prisma } from "@/lib/prisma";
import { naturalSortCompare } from "@/lib/utils";

export const STARTING_BATCH_NOS = new Set([
  "FILLED_STARTING",
  "EMPTY_STARTING",
  "STARTING_STOCK",
  "OPENING",
]);

export function isStartingBatch(batchNo: string | null | undefined): boolean {
  return !!batchNo && STARTING_BATCH_NOS.has(batchNo);
}

/**
 * Identifies auto-generated GodownInventory mirror rows created by GodownRecord entry/exit.
 * Uses godownRecordId when present, with legacy notes fallback for older rows.
 */
export function isPlantMirrorMovement(gm: {
  godownRecordId?: string | null;
  notes?: string | null;
}): boolean {
  if (gm.godownRecordId) return true;
  if (!gm.notes) return false;
  return (
    gm.notes.startsWith("Approved: Co. Vehicle") ||
    gm.notes.startsWith("Co. Vehicle")
  );
}

/**
 * Parses a "YYYY-MM-DD" string (or Date) into local start-of-day and end-of-day bounds,
 * avoiding UTC-shift issues on YYYY-MM-DD inputs.
 */
export function getLocalDayBounds(dateInput: string | Date): {
  dayStart: Date;
  dayEnd: Date;
  dateStr: string;
} {
  let year: number;
  let month: number;
  let day: number;

  if (typeof dateInput === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    const [y, m, d] = dateInput.trim().split("-").map(Number);
    year = y;
    month = m - 1;
    day = d;
  } else {
    const dt = new Date(dateInput);
    year = dt.getFullYear();
    month = dt.getMonth();
    day = dt.getDate();
  }

  const dayStart = new Date(year, month, day, 0, 0, 0, 0);
  const dayEnd = new Date(year, month, day, 23, 59, 59, 999);
  const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  return { dayStart, dayEnd, dateStr };
}

export function sortCatalogProducts<T extends { name: string; sortOrder?: number }>(
  products: T[]
): T[] {
  const copy = [...products];
  const hasCustomSort = copy.some((p) => (p.sortOrder ?? 0) !== 0);
  if (!hasCustomSort) {
    copy.sort((a, b) => naturalSortCompare(a.name, b.name));
  } else {
    copy.sort(
      (a, b) =>
        (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
        naturalSortCompare(a.name, b.name)
    );
  }
  return copy;
}

export interface GodownRecordParsedItems {
  entryItems: Array<{ productId?: string; productName?: string; qty: number }>;
  exitItems: Array<{ productId?: string; productName?: string; qty: number }>;
}

/**
 * Extracts per-product entry (filled received) and exit (empty returned) items from a GodownRecord.
 */
export function parseGodownRecordItems(
  record: {
    items: unknown;
    filledCylindersReceived: number;
    emptyCylindersReturned: number;
  },
  fallbackProduct?: { id: string; name: string } | null
): GodownRecordParsedItems {
  let raw: any = record.items;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }

  const entryItems: Array<{ productId?: string; productName?: string; qty: number }> = [];
  const exitItems: Array<{ productId?: string; productName?: string; qty: number }> = [];

  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    if (Array.isArray(raw.entryItems)) {
      for (const it of raw.entryItems) {
        const qty = Number(it?.qty ?? it?.filledReceived ?? 0);
        if (qty > 0) {
          entryItems.push({
            productId: it.productId,
            productName: it.productName,
            qty,
          });
        }
      }
    }
    if (Array.isArray(raw.exitItems)) {
      for (const it of raw.exitItems) {
        const qty = Number(it?.qty ?? it?.emptyReturned ?? 0);
        if (qty > 0) {
          exitItems.push({
            productId: it.productId,
            productName: it.productName,
            qty,
          });
        }
      }
    }
  } else if (Array.isArray(raw) && raw.length > 0) {
    for (const it of raw) {
      const fQty = Number(it?.filledReceived ?? it?.qty ?? 0);
      const eQty = Number(it?.emptyReturned ?? 0);
      if (fQty > 0) {
        entryItems.push({
          productId: it.productId,
          productName: it.productName,
          qty: fQty,
        });
      }
      if (eQty > 0) {
        exitItems.push({
          productId: it.productId,
          productName: it.productName,
          qty: eQty,
        });
      }
    }
  } else if (fallbackProduct) {
    if ((record.filledCylindersReceived || 0) > 0) {
      entryItems.push({
        productId: fallbackProduct.id,
        productName: fallbackProduct.name,
        qty: record.filledCylindersReceived,
      });
    }
    if ((record.emptyCylindersReturned || 0) > 0) {
      exitItems.push({
        productId: fallbackProduct.id,
        productName: fallbackProduct.name,
        qty: record.emptyCylindersReturned,
      });
    }
  }

  return { entryItems, exitItems };
}

/**
 * Matches an item row to a catalog Product by productId first, then exact normalized productName.
 */
export function resolveProductId(
  item: { productId?: string | null; productName?: string | null },
  productIdSet: Set<string>,
  nameToIdMap: Map<string, string>
): string | null {
  if (item.productId && productIdSet.has(item.productId)) {
    return item.productId;
  }
  if (item.productName) {
    const id = nameToIdMap.get(item.productName.trim().toLowerCase());
    if (id) return id;
  }
  return null;
}

export interface ProductLiveStock {
  productId: string;
  productName: string;
  isCylinder: boolean;
  unitCost: number;
  saleRate: number;
  /** Filled/usable units currently in godown */
  godownFilled: number;
  /** Empty cylinders currently in godown (0 for non-cylinder accessories) */
  godownEmpty: number;
  /** Filled/usable units currently at office counter */
  officeStock: number;
  /** Total filled/usable units across agency (godown + office + active vehicles) */
  totalFilled: number;
  /** Total empty cylinders across agency */
  totalEmpty: number;
}

/**
 * Single source of truth for live per-product stock across Godown, Office, and Agency Totals.
 * Strictly separates FILLED vs EMPTY stock so empty starting stock or plant empty returns
 * never distort filled stock counts.
 */
export async function getAgencyLiveStockSummary(
  agencyId: string,
  asOfDate?: Date
): Promise<{
  products: ProductLiveStock[];
  byProductId: Record<string, ProductLiveStock>;
}> {
  const dateFilter = asOfDate ? { lte: asOfDate } : undefined;

  const [
    rawProducts,
    godownMoves,
    approvedGodownRecords,
    tripLogs,
    deliveries,
    commercialSales,
    officeTxns,
  ] = await Promise.all([
    prisma.product.findMany({
      where: { agencyId, isActive: true, isDeleted: false },
      select: {
        id: true,
        name: true,
        isCylinder: true,
        unitCost: true,
        saleRate: true,
        sortOrder: true,
      },
    }),
    prisma.godownInventory.findMany({
      where: {
        agencyId,
        ...(dateFilter ? { date: dateFilter } : {}),
      },
      select: {
        productId: true,
        moveType: true,
        stockType: true,
        qty: true,
        batchNo: true,
        godownRecordId: true,
        notes: true,
      },
    }),
    prisma.godownRecord.findMany({
      where: {
        agencyId,
        isDeleted: false,
        status: "APPROVED",
        ...(dateFilter ? { entryDate: dateFilter } : {}),
      },
      select: {
        id: true,
        items: true,
        filledCylindersReceived: true,
        emptyCylindersReturned: true,
      },
    }),
    prisma.vehicleTripLog.findMany({
      where: {
        agencyId,
        isDeleted: false,
        ...(dateFilter ? { date: dateFilter } : {}),
      },
      select: {
        tripStatus: true,
        cylindersLoaded: true,
        cylindersReturned: true,
        cylindersDelivered: true,
        items: true,
      },
    }),
    prisma.deliveryRecord.findMany({
      where: {
        agencyId,
        status: "DELIVERED",
        ...(dateFilter ? { date: dateFilter } : {}),
      },
      select: {
        productId: true,
        deliveredQty: true,
        returnedQty: true,
      },
    }),
    prisma.commercialSale.findMany({
      where: {
        agencyId,
        ...(dateFilter ? { date: dateFilter } : {}),
      },
      select: {
        productId: true,
        qty: true,
      },
    }),
    prisma.officeTransaction.findMany({
      where: {
        agencyId,
        ...(dateFilter ? { date: dateFilter } : {}),
      },
      select: {
        type: true,
        inventoryId: true,
        productName: true,
        qty: true,
      },
    }),
  ]);

  const products = sortCatalogProducts(rawProducts);
  const productIdSet = new Set(products.map((p) => p.id));
  const nameToIdMap = new Map(products.map((p) => [p.name.trim().toLowerCase(), p.id]));
  const cylinderProducts = products.filter((p) => p.isCylinder);
  const singleCylinderFallback = cylinderProducts.length === 1 ? cylinderProducts[0] : null;

  // Per-product accumulators
  const acc: Record<
    string,
    {
      startingFilled: number;
      startingEmpty: number;
      manualFilledIn: number;
      manualFilledToOffice: number;
      manualEmptyIn: number;
      manualEmptyOut: number;
      plantMirrorFilledIn: number;
      plantMirrorEmptyOut: number;
      plantRecordFilledIn: number;
      plantRecordEmptyOut: number;
      vehicleLoaded: number;
      vehicleUnsoldReturned: number;
      vehicleEmptyReturned: number;
      deliveredQty: number;
      deliveryEmpties: number;
      commercialSalesQty: number;
      officeOutQty: number;
      officeRefillEmpties: number;
    }
  > = {};

  for (const p of products) {
    acc[p.id] = {
      startingFilled: 0,
      startingEmpty: 0,
      manualFilledIn: 0,
      manualFilledToOffice: 0,
      manualEmptyIn: 0,
      manualEmptyOut: 0,
      plantMirrorFilledIn: 0,
      plantMirrorEmptyOut: 0,
      plantRecordFilledIn: 0,
      plantRecordEmptyOut: 0,
      vehicleLoaded: 0,
      vehicleUnsoldReturned: 0,
      vehicleEmptyReturned: 0,
      deliveredQty: 0,
      deliveryEmpties: 0,
      commercialSalesQty: 0,
      officeOutQty: 0,
      officeRefillEmpties: 0,
    };
  }

  // 1. GodownInventory rows (separated cleanly by stockType + starting/plant/manual)
  for (const gm of godownMoves) {
    const bucket = acc[gm.productId];
    if (!bucket) continue;

    const isEmpty = gm.stockType === "EMPTY" || gm.batchNo === "EMPTY_STARTING";
    const isMirror = isPlantMirrorMovement(gm);
    const isStart = isStartingBatch(gm.batchNo);

    if (isEmpty) {
      if (gm.moveType === "RECEIVED") {
        if (isStart) bucket.startingEmpty += gm.qty;
        else bucket.manualEmptyIn += gm.qty;
      } else {
        if (isMirror) bucket.plantMirrorEmptyOut += gm.qty;
        else bucket.manualEmptyOut += gm.qty;
      }
    } else {
      if (gm.moveType === "RECEIVED") {
        if (isStart) bucket.startingFilled += gm.qty;
        else if (isMirror) bucket.plantMirrorFilledIn += gm.qty;
        else bucket.manualFilledIn += gm.qty;
      } else {
        if (!isMirror) bucket.manualFilledToOffice += gm.qty;
      }
    }
  }

  // 2. Approved GodownRecord totals (used directly if higher/authoritative, avoiding double counting mirrors)
  for (const gr of approvedGodownRecords) {
    const parsed = parseGodownRecordItems(gr, singleCylinderFallback);
    for (const it of parsed.entryItems) {
      const pid = resolveProductId(it, productIdSet, nameToIdMap);
      if (pid && acc[pid]) acc[pid].plantRecordFilledIn += it.qty;
    }
    for (const it of parsed.exitItems) {
      const pid = resolveProductId(it, productIdSet, nameToIdMap);
      if (pid && acc[pid]) acc[pid].plantRecordEmptyOut += it.qty;
    }
  }

  // 3. VehicleTripLog totals
  for (const trip of tripLogs) {
    const isReturned = trip.tripStatus === "RETURNED" || trip.tripStatus === "PARTIAL_RETURN";
    let tripItems: any[] = [];
    if (typeof trip.items === "string") {
      try {
        tripItems = JSON.parse(trip.items);
      } catch {
        tripItems = [];
      }
    } else if (Array.isArray(trip.items)) {
      tripItems = trip.items as any[];
    }

    if (tripItems.length > 0) {
      for (const it of tripItems) {
        const pid = resolveProductId(it, productIdSet, nameToIdMap);
        if (!pid || !acc[pid]) continue;
        acc[pid].vehicleLoaded += Number(it.loaded) || 0;
        if (isReturned) {
          acc[pid].vehicleUnsoldReturned += Number(it.unsoldReturned) || 0;
          acc[pid].vehicleEmptyReturned += Number(it.emptyReturned) || 0;
        }
      }
    } else if (singleCylinderFallback && acc[singleCylinderFallback.id]) {
      acc[singleCylinderFallback.id].vehicleLoaded += Number(trip.cylindersLoaded) || 0;
      if (isReturned) {
        acc[singleCylinderFallback.id].vehicleUnsoldReturned += Number(trip.cylindersReturned) || 0;
        acc[singleCylinderFallback.id].vehicleEmptyReturned += Number(trip.cylindersDelivered) || 0;
      }
    }
  }

  // 4. Customer Deliveries
  for (const d of deliveries) {
    if (!acc[d.productId]) continue;
    acc[d.productId].deliveredQty += d.deliveredQty || 0;
    acc[d.productId].deliveryEmpties += d.returnedQty || 0;
  }

  // 5. Commercial Sales
  for (const cs of commercialSales) {
    if (!acc[cs.productId]) continue;
    acc[cs.productId].commercialSalesQty += cs.qty || 0;
  }

  // 6. Office Transactions
  for (const ot of officeTxns) {
    const pid = resolveProductId(
      { productId: ot.inventoryId, productName: ot.productName },
      productIdSet,
      nameToIdMap
    );
    if (!pid || !acc[pid]) continue;
    const q = ot.qty || 0;
    acc[pid].officeOutQty += q;
    if (ot.type === "CYLINDER_REFILL") {
      acc[pid].officeRefillEmpties += q;
    }
  }

  const byProductId: Record<string, ProductLiveStock> = {};
  const resultList: ProductLiveStock[] = products.map((p) => {
    const b = acc[p.id];

    // Authoritative plant movement avoids mirror double-count while honoring legacy records
    const plantFilledIn = Math.max(b.plantRecordFilledIn, b.plantMirrorFilledIn);
    const plantEmptyOut = Math.max(b.plantRecordEmptyOut, b.plantMirrorEmptyOut);

    const totalFilledIn = b.startingFilled + plantFilledIn + b.manualFilledIn;
    const totalOutflow = b.deliveredQty + b.commercialSalesQty + b.officeOutQty;

    const officeStock = Math.max(0, b.manualFilledToOffice - b.officeOutQty);
    const vehicleNetOut = Math.max(0, b.vehicleLoaded - b.vehicleUnsoldReturned);

    // Filled available in godown accounts for both fleet vehicle loads and direct deliveries when trips aren't logged
    const fieldDispatchedOut = Math.max(vehicleNetOut, b.deliveredQty + b.commercialSalesQty);
    const godownFilled = Math.max(0, totalFilledIn - b.manualFilledToOffice - fieldDispatchedOut);

    const totalFilled = Math.max(0, totalFilledIn - totalOutflow);

    let godownEmpty = 0;
    let totalEmpty = 0;
    if (p.isCylinder) {
      const emptiesCollected =
        Math.max(b.deliveryEmpties, b.vehicleEmptyReturned) + b.officeRefillEmpties;
      const totalEmptyIn = b.startingEmpty + b.manualEmptyIn + emptiesCollected;
      const totalEmptyOut = plantEmptyOut + b.manualEmptyOut;
      godownEmpty = Math.max(0, totalEmptyIn - totalEmptyOut);
      totalEmpty = godownEmpty;
    }

    const row: ProductLiveStock = {
      productId: p.id,
      productName: p.name,
      isCylinder: p.isCylinder,
      unitCost: p.unitCost,
      saleRate: p.saleRate,
      godownFilled,
      godownEmpty,
      officeStock,
      totalFilled,
      totalEmpty,
    };
    byProductId[p.id] = row;
    return row;
  });

  return { products: resultList, byProductId };
}

/**
 * Returns { officeStock, godownStock, godownEmpty } keyed by productId
 * for Vehicle Loading guards, GST invoicing, Office transactions, and Godown pages.
 */
export async function getUnifiedProductStockMap(
  agencyId: string
): Promise<Record<string, { officeStock: number; godownStock: number; godownEmpty: number }>> {
  const { products } = await getAgencyLiveStockSummary(agencyId);
  const map: Record<string, { officeStock: number; godownStock: number; godownEmpty: number }> = {};
  for (const p of products) {
    map[p.productId] = {
      officeStock: p.officeStock,
      godownStock: p.godownFilled,
      godownEmpty: p.godownEmpty,
    };
  }
  return map;
}

