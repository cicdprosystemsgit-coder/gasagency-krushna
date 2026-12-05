import { prisma } from "@/lib/prisma";

/** Global client or an interactive-transaction client. */
type StockDb = typeof prisma | Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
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
  minStock?: number;
  maxStock?: number;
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

export interface ProductDailyStockRow extends ProductLiveStock {
  openingFull: number;
  openingEmpty: number;
  loadReceivedFull: number;
  loadReceivedEmpty: number;
  deliveredQty: number;
  ncTvQty: number;
  emptiesReceived: number;
  closingFull: number;
  closingEmpty: number;
}

interface DayFieldBucket {
  vehicleLoaded: number;
  vehicleUnsoldReturned: number;
  vehicleEmptyReturned: number;
  delivered: number;
  deliveryEmpties: number;
  commercialSales: number;
  officeRefillEmpties: number;
  officeNcTv: number;
}

function getGodownRecordExitDate(record: { items: unknown; entryDate: Date }): Date {
  let raw: any = record.items;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }
  if (raw && typeof raw === "object" && !Array.isArray(raw) && raw.exitDate) {
    const parsed = new Date(raw.exitDate);
    if (!isNaN(parsed.getTime())) return parsed;
  }
  return record.entryDate;
}

/**
 * Computes both live godown/office stock and daily opening/movement/closing tally
 * from a single shared per-day calculation path, eliminating all-time Math.max masking
 * and keeping Godown Dashboard, Godown Management, and Daily Stock Register 1:1 aligned.
 */
export async function getAgencyStockWithRegisterBreakdown(
  agencyId: string,
  targetDateStr?: string,
  /** Pass the transaction client when checking stock inside a stock-locked transaction. */
  db: StockDb = prisma
): Promise<{
  products: ProductDailyStockRow[];
  byProductId: Record<string, ProductDailyStockRow>;
  dateStr: string;
}> {
  const effectiveBounds = targetDateStr
    ? getLocalDayBounds(targetDateStr)
    : getLocalDayBounds(new Date());
  const { dayStart, dayEnd, dateStr } = effectiveBounds;
  const dateFilter = targetDateStr ? { lte: dayEnd } : { lte: dayEnd };

  const [
    rawProducts,
    godownMoves,
    approvedGodownRecords,
    tripLogs,
    deliveries,
    commercialSales,
    officeTxns,
  ] = await Promise.all([
    db.product.findMany({
      where: { agencyId, isActive: true, isDeleted: false },
      select: {
        id: true,
        name: true,
        isCylinder: true,
        unitCost: true,
        saleRate: true,
        sortOrder: true,
        minStock: true,
        maxStock: true,
      },
    }),
    db.godownInventory.findMany({
      where: { agencyId, date: dateFilter },
      select: {
        date: true,
        productId: true,
        productName: true,
        moveType: true,
        stockType: true,
        qty: true,
        batchNo: true,
        godownRecordId: true,
        notes: true,
      },
    }),
    db.godownRecord.findMany({
      where: {
        agencyId,
        isDeleted: false,
        status: "APPROVED",
        entryDate: dateFilter,
      },
      select: {
        id: true,
        entryDate: true,
        items: true,
        filledCylindersReceived: true,
        emptyCylindersReturned: true,
      },
    }),
    db.vehicleTripLog.findMany({
      where: {
        agencyId,
        isDeleted: false,
        date: dateFilter,
      },
      select: {
        date: true,
        tripStatus: true,
        cylindersLoaded: true,
        cylindersReturned: true,
        cylindersDelivered: true,
        items: true,
      },
    }),
    db.deliveryRecord.findMany({
      where: {
        agencyId,
        status: "DELIVERED",
        date: dateFilter,
      },
      select: {
        date: true,
        productId: true,
        productName: true,
        deliveredQty: true,
        returnedQty: true,
      },
    }),
    db.commercialSale.findMany({
      where: {
        agencyId,
        date: dateFilter,
      },
      select: {
        date: true,
        productId: true,
        productName: true,
        qty: true,
      },
    }),
    db.officeTransaction.findMany({
      where: {
        agencyId,
        date: dateFilter,
      },
      select: {
        date: true,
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

  const acc: Record<
    string,
    {
      startingFilled: number;
      startingEmpty: number;
      priorManualFilledIn: number;
      todayManualFilledIn: number;
      priorManualToOffice: number;
      todayManualToOffice: number;
      priorManualEmptyIn: number;
      todayManualEmptyIn: number;
      priorManualEmptyOut: number;
      todayManualEmptyOut: number;
      priorPlantMirrorFilledIn: number;
      todayPlantMirrorFilledIn: number;
      priorPlantMirrorEmptyOut: number;
      todayPlantMirrorEmptyOut: number;
      priorPlantRecordFilledIn: number;
      todayPlantRecordFilledIn: number;
      priorPlantRecordEmptyOut: number;
      todayPlantRecordEmptyOut: number;
      priorOfficeOutQty: number;
      todayOfficeOutQty: number;
      todayOfficeNcTvQty: number;
      days: Record<string, DayFieldBucket>;
    }
  > = {};

  for (const p of products) {
    acc[p.id] = {
      startingFilled: 0,
      startingEmpty: 0,
      priorManualFilledIn: 0,
      todayManualFilledIn: 0,
      priorManualToOffice: 0,
      todayManualToOffice: 0,
      priorManualEmptyIn: 0,
      todayManualEmptyIn: 0,
      priorManualEmptyOut: 0,
      todayManualEmptyOut: 0,
      priorPlantMirrorFilledIn: 0,
      todayPlantMirrorFilledIn: 0,
      priorPlantMirrorEmptyOut: 0,
      todayPlantMirrorEmptyOut: 0,
      priorPlantRecordFilledIn: 0,
      todayPlantRecordFilledIn: 0,
      priorPlantRecordEmptyOut: 0,
      todayPlantRecordEmptyOut: 0,
      priorOfficeOutQty: 0,
      todayOfficeOutQty: 0,
      todayOfficeNcTvQty: 0,
      days: {},
    };
  }

  const getDayBucket = (productId: string, d: Date): DayFieldBucket | null => {
    const prodBucket = acc[productId];
    if (!prodBucket) return null;
    const key = getLocalDayBounds(d).dateStr;
    if (!prodBucket.days[key]) {
      prodBucket.days[key] = {
        vehicleLoaded: 0,
        vehicleUnsoldReturned: 0,
        vehicleEmptyReturned: 0,
        delivered: 0,
        deliveryEmpties: 0,
        commercialSales: 0,
        officeRefillEmpties: 0,
        officeNcTv: 0,
      };
    }
    return prodBucket.days[key];
  };

  // 1. GodownInventory rows (starting stock + manual transfers + plant mirrors)
  for (const gm of godownMoves) {
    const pid = resolveProductId(
      { productId: gm.productId, productName: gm.productName },
      productIdSet,
      nameToIdMap
    );
    if (!pid || !acc[pid]) continue;
    const bucket = acc[pid];

    const isEmpty = gm.stockType === "EMPTY" || gm.batchNo === "EMPTY_STARTING";
    const isMirror = isPlantMirrorMovement(gm);
    const isStart = isStartingBatch(gm.batchNo);
    const isBeforeToday = gm.date < dayStart;

    if (isStart) {
      if (gm.moveType === "RECEIVED") {
        if (isEmpty) bucket.startingEmpty += gm.qty;
        else bucket.startingFilled += gm.qty;
      }
      continue;
    }

    if (isEmpty) {
      if (gm.moveType === "RECEIVED") {
        if (isBeforeToday) bucket.priorManualEmptyIn += gm.qty;
        else bucket.todayManualEmptyIn += gm.qty;
      } else {
        if (isMirror) {
          if (isBeforeToday) bucket.priorPlantMirrorEmptyOut += gm.qty;
          else bucket.todayPlantMirrorEmptyOut += gm.qty;
        } else {
          if (isBeforeToday) bucket.priorManualEmptyOut += gm.qty;
          else bucket.todayManualEmptyOut += gm.qty;
        }
      }
    } else {
      if (gm.moveType === "RECEIVED") {
        if (isMirror) {
          if (isBeforeToday) bucket.priorPlantMirrorFilledIn += gm.qty;
          else bucket.todayPlantMirrorFilledIn += gm.qty;
        } else {
          if (isBeforeToday) bucket.priorManualFilledIn += gm.qty;
          else bucket.todayManualFilledIn += gm.qty;
        }
      } else if (!isMirror) {
        if (isBeforeToday) bucket.priorManualToOffice += gm.qty;
        else bucket.todayManualToOffice += gm.qty;
      }
    }
  }

  // 2. Approved GodownRecord totals
  for (const gr of approvedGodownRecords) {
    const parsed = parseGodownRecordItems(gr, singleCylinderFallback);
    const exitDate = getGodownRecordExitDate(gr);
    const entryIsBeforeToday = gr.entryDate < dayStart;
    const exitIsBeforeToday = exitDate < dayStart;
    const exitIsOnOrBeforeToday = exitDate <= dayEnd;

    for (const it of parsed.entryItems) {
      const pid = resolveProductId(it, productIdSet, nameToIdMap);
      if (!pid || !acc[pid]) continue;
      if (entryIsBeforeToday) acc[pid].priorPlantRecordFilledIn += it.qty;
      else acc[pid].todayPlantRecordFilledIn += it.qty;
    }
    if (exitIsOnOrBeforeToday) {
      for (const it of parsed.exitItems) {
        const pid = resolveProductId(it, productIdSet, nameToIdMap);
        if (!pid || !acc[pid]) continue;
        if (exitIsBeforeToday) acc[pid].priorPlantRecordEmptyOut += it.qty;
        else acc[pid].todayPlantRecordEmptyOut += it.qty;
      }
    }
  }

  // 3. VehicleTripLog totals grouped per day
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
        const dayB = pid ? getDayBucket(pid, trip.date) : null;
        if (!dayB) continue;
        dayB.vehicleLoaded += Number(it.loaded) || 0;
        if (isReturned) {
          dayB.vehicleUnsoldReturned += Number(it.unsoldReturned) || 0;
          dayB.vehicleEmptyReturned += Number(it.emptyReturned) || 0;
        }
      }
    } else if (singleCylinderFallback) {
      const dayB = getDayBucket(singleCylinderFallback.id, trip.date);
      if (dayB) {
        dayB.vehicleLoaded += Number(trip.cylindersLoaded) || 0;
        if (isReturned) {
          dayB.vehicleUnsoldReturned += Number(trip.cylindersReturned) || 0;
          dayB.vehicleEmptyReturned += Number(trip.cylindersDelivered) || 0;
        }
      }
    }
  }

  // 4. Customer Deliveries grouped per day
  for (const d of deliveries) {
    const pid = resolveProductId(
      { productId: d.productId, productName: d.productName },
      productIdSet,
      nameToIdMap
    );
    const dayB = pid ? getDayBucket(pid, d.date) : null;
    if (!dayB) continue;
    dayB.delivered += d.deliveredQty || 0;
    dayB.deliveryEmpties += d.returnedQty || 0;
  }

  // 5. Commercial Sales grouped per day
  for (const cs of commercialSales) {
    const pid = resolveProductId(
      { productId: cs.productId, productName: cs.productName },
      productIdSet,
      nameToIdMap
    );
    const dayB = pid ? getDayBucket(pid, cs.date) : null;
    if (!dayB) continue;
    dayB.commercialSales += cs.qty || 0;
  }

  // 6. Office Transactions (cumulative office counter balance + daily refill empties / NC)
  for (const ot of officeTxns) {
    const pid = resolveProductId(
      { productId: ot.inventoryId, productName: ot.productName },
      productIdSet,
      nameToIdMap
    );
    if (!pid || !acc[pid]) continue;
    const q = ot.qty || 0;
    const isBeforeToday = ot.date < dayStart;

    if (isBeforeToday) acc[pid].priorOfficeOutQty += q;
    else acc[pid].todayOfficeOutQty += q;

    if (ot.type === "NEW_CONNECTION" && !isBeforeToday) {
      acc[pid].todayOfficeNcTvQty += q;
    }

    if (ot.type === "CYLINDER_REFILL") {
      const dayB = getDayBucket(pid, ot.date);
      if (dayB) dayB.officeRefillEmpties += q;
    }
  }

  const byProductId: Record<string, ProductDailyStockRow> = {};
  const resultList: ProductDailyStockRow[] = products.map((p) => {
    const b = acc[p.id];

    const totalPlantRecordFilled = b.priorPlantRecordFilledIn + b.todayPlantRecordFilledIn;
    const totalPlantMirrorFilled = b.priorPlantMirrorFilledIn + b.todayPlantMirrorFilledIn;
    const priorPlantFilledIn = Math.max(b.priorPlantRecordFilledIn, b.priorPlantMirrorFilledIn);
    const totalPlantFilledIn = Math.max(totalPlantRecordFilled, totalPlantMirrorFilled);
    const todayPlantFilledIn = Math.max(0, totalPlantFilledIn - priorPlantFilledIn);

    const totalPlantRecordEmpty = b.priorPlantRecordEmptyOut + b.todayPlantRecordEmptyOut;
    const totalPlantMirrorEmpty = b.priorPlantMirrorEmptyOut + b.todayPlantMirrorEmptyOut;
    const priorPlantEmptyOut = Math.max(b.priorPlantRecordEmptyOut, b.priorPlantMirrorEmptyOut);
    const totalPlantEmptyOut = Math.max(totalPlantRecordEmpty, totalPlantMirrorEmpty);
    const todayPlantEmptyOut = Math.max(0, totalPlantEmptyOut - priorPlantEmptyOut);

    const totalManualFilledIn = b.priorManualFilledIn + b.todayManualFilledIn;
    const totalManualToOffice = b.priorManualToOffice + b.todayManualToOffice;
    const totalOfficeOut = b.priorOfficeOutQty + b.todayOfficeOutQty;

    const priorOfficeDeducted = Math.max(b.priorManualToOffice, b.priorOfficeOutQty);
    const totalOfficeDeducted = Math.max(totalManualToOffice, totalOfficeOut);
    const todayOfficeDeducted = Math.max(0, totalOfficeDeducted - priorOfficeDeducted);

    // Per-day field reconciliation prevents older unlogged-trip deliveries from masking today's vehicle loads
    let priorFieldOut = 0;
    let todayFieldOut = 0;
    let totalDeliveredAndCommercial = 0;
    let priorFieldEmptiesIn = 0;
    let todayFieldEmptiesIn = 0;

    for (const [dKey, d] of Object.entries(b.days)) {
      const dayVehicleNetOut = Math.max(0, d.vehicleLoaded - d.vehicleUnsoldReturned);
      const dayDeliveriesOut = d.delivered + d.commercialSales;
      const dayFieldOut = Math.max(dayVehicleNetOut, dayDeliveriesOut);
      const dayEmptiesIn =
        Math.max(d.deliveryEmpties, d.vehicleEmptyReturned) + d.officeRefillEmpties;

      totalDeliveredAndCommercial += dayDeliveriesOut;

      if (dKey < dateStr) {
        priorFieldOut += dayFieldOut;
        priorFieldEmptiesIn += dayEmptiesIn;
      } else if (dKey === dateStr) {
        todayFieldOut += dayFieldOut;
        todayFieldEmptiesIn += dayEmptiesIn;
      }
    }

    const totalFieldOut = priorFieldOut + todayFieldOut;
    const totalFilledIn = b.startingFilled + totalPlantFilledIn + totalManualFilledIn;
    const totalOutflow = totalDeliveredAndCommercial + totalOfficeOut;

    const officeStock = Math.max(0, totalManualToOffice - totalOfficeOut);
    const godownFilled = Math.max(0, totalFilledIn - totalOfficeDeducted - totalFieldOut);
    const totalFilled = Math.max(0, totalFilledIn - totalOutflow);

    const openingFull = Math.max(
      0,
      b.startingFilled + priorPlantFilledIn + b.priorManualFilledIn - priorFieldOut - priorOfficeDeducted
    );
    const loadReceivedFull = todayPlantFilledIn + b.todayManualFilledIn;
    const todayFilledOutTotal = todayFieldOut + todayOfficeDeducted;
    const ncTvQty = Math.min(b.todayOfficeNcTvQty, todayFilledOutTotal);
    const deliveredQty = Math.max(0, todayFilledOutTotal - ncTvQty);
    const closingFull = godownFilled;

    let godownEmpty = 0;
    let totalEmpty = 0;
    let openingEmpty = 0;
    let emptiesReceived = 0;
    let loadReceivedEmpty = 0;
    let closingEmpty = 0;

    if (p.isCylinder) {
      const totalManualEmptyIn = b.priorManualEmptyIn + b.todayManualEmptyIn;
      const totalManualEmptyOut = b.priorManualEmptyOut + b.todayManualEmptyOut;
      const totalEmptiesIn = priorFieldEmptiesIn + todayFieldEmptiesIn;

      openingEmpty = Math.max(
        0,
        b.startingEmpty + b.priorManualEmptyIn + priorFieldEmptiesIn - priorPlantEmptyOut - b.priorManualEmptyOut
      );
      emptiesReceived = b.todayManualEmptyIn + todayFieldEmptiesIn;
      loadReceivedEmpty = todayPlantEmptyOut + b.todayManualEmptyOut;

      godownEmpty = Math.max(
        0,
        b.startingEmpty + totalManualEmptyIn + totalEmptiesIn - totalPlantEmptyOut - totalManualEmptyOut
      );
      totalEmpty = godownEmpty;
      closingEmpty = godownEmpty;
    }

    const row: ProductDailyStockRow = {
      productId: p.id,
      productName: p.name,
      isCylinder: p.isCylinder,
      unitCost: p.unitCost,
      saleRate: p.saleRate,
      minStock: p.minStock && p.minStock > 0 ? p.minStock : undefined,
      maxStock: p.maxStock && p.maxStock > 0 ? p.maxStock : undefined,
      godownFilled,
      godownEmpty,
      officeStock,
      totalFilled,
      totalEmpty,
      openingFull,
      openingEmpty,
      loadReceivedFull,
      loadReceivedEmpty,
      deliveredQty,
      ncTvQty,
      emptiesReceived,
      closingFull,
      closingEmpty,
    };
    byProductId[p.id] = row;
    return row;
  });

  return { products: resultList, byProductId, dateStr };
}

/**
 * Single source of truth for live per-product stock across Godown, Office, and Agency Totals.
 * Uses per-day field reconciliation so unlogged past deliveries do not mask current vehicle loads.
 */
export async function getAgencyLiveStockSummary(
  agencyId: string,
  asOfDate?: Date,
  db: StockDb = prisma
): Promise<{
  products: ProductLiveStock[];
  byProductId: Record<string, ProductLiveStock>;
}> {
  const dateStr = asOfDate ? getLocalDayBounds(asOfDate).dateStr : undefined;
  const { products, byProductId } = await getAgencyStockWithRegisterBreakdown(agencyId, dateStr, db);
  return { products, byProductId };
}

/**
 * Returns { officeStock, godownStock, godownEmpty } keyed by productId
 * for Vehicle Loading guards, GST invoicing, Office transactions, and Godown pages.
 */
export async function getUnifiedProductStockMap(
  agencyId: string,
  db: StockDb = prisma
): Promise<Record<string, { officeStock: number; godownStock: number; godownEmpty: number }>> {
  const { products } = await getAgencyLiveStockSummary(agencyId, undefined, db);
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

