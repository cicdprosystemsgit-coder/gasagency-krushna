"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import {
  getLocalDayBounds,
  isPlantMirrorMovement,
  isStartingBatch,
  parseGodownRecordItems,
  resolveProductId,
  sortCatalogProducts,
} from "@/lib/stock-accounting";

export interface StockRegisterFilterDate {
  date: string;
}

export interface CylinderCategorySummary {
  categoryKey: string; // Product.id (synced 1:1 with agency Product catalog)
  label: string;       // Exact Product.name
  isCylinder: boolean;
  openingFull: number;
  openingEmpty: number;
  loadReceivedFull: number;
  loadReceivedEmpty: number; // Empties returned to oil company plant (-)
  deliveredQty: number;      // Dispatched/delivered/sold (-)
  ncTvQty: number;           // New Connection / TV (-)
  emptiesReceived: number;   // Empties received from deliveries/counter/manual (+)
  closingFull: number;
  closingEmpty: number;
  physicalFull?: number;
  physicalEmpty?: number;
  diffFull?: number;
  diffEmpty?: number;
  minStock?: number;   // Minimum stock limit set by agency owner
  maxStock?: number;   // Maximum stock limit set by agency owner
  stockStatus?: "LOW" | "NORMAL" | "OVERSTOCK";
}

export interface StaffStockBalance {
  staffId: string;
  staffName: string;
  openingEmptyBalance: number;
  cylindersIssuedToday: number;
  cylindersDeliveredToday: number;
  emptiesReturnedToday: number;
  pendingWithStaff: number;
  breakdownByProduct: Record<string, { issued: number; delivered: number; returned: number }>;
}

export interface ProductMovementLog {
  id: string;
  timestamp: string;
  movementType:
    | "TRUCK_RECEIVED"
    | "OFFICE_INWARD"
    | "VEHICLE_DISPATCH"
    | "CUSTOMER_DELIVERY"
    | "COUNTER_SALE"
    | "DELIVERY_CANCELLED"
    | "EMPTY_RETURN"
    | "STARTING_STOCK";
  movementLabel: string;
  sourceOrDestination: string;
  qtyChanged: number;
  fullStockAfter: number;
  emptyStockAfter: number;
  notes?: string | null;
}

export interface DeliveryBoyUdhariRecord {
  id: string;
  dailyClosingId: string;
  deliveryBoyId: string;
  deliveryBoyName: string;
  deliveryBoyPhone: string | null;
  isOfficeSale: boolean;
  totalDelivered: number;
  returnedQty: number;
  expectedTotal: number;
  onlineAmount: number;
  customerUdhari: number;
  expectedCash: number;
  actualCashGiven: number;
  shortageAmount: number;
  excessAmount: number;
  shortageAddedToUdhari: boolean;
  submissionStatus: string;
  submittedAt: string | null;
  managerVerifiedAt: string | null;
  adminConfirmedAt: string | null;
  totalOutstandingUdhari: number;
  notes: string | null;
  dailyClosingStatus: string;
}

function legacyCategoryKeyForName(pName: string): string {
  const lower = pName.toLowerCase();
  if (lower.includes("14.2") || lower.includes("dom")) return "14.2kg";
  if (lower.includes("19") || lower.includes("comm")) return "19kg";
  if (lower.includes("47.5") || lower.includes("47")) return "47.5kg";
  if (lower.includes("5") && lower.includes("com")) return "5kg_com";
  if (lower.includes("5")) return "5kg_dom";
  return "other";
}

export async function getDailyStockRegisterData(dateStr: string) {
  const session = await getSession();
  if (!session || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const agencyId = session.agencyId;
  const { dayStart, dayEnd, dateStr: normalizedDate } = getLocalDayBounds(dateStr);

  // 1. Fetch agency products (exact catalog items, sorted consistently)
  const rawProducts = await prisma.product.findMany({
    where: { agencyId, isActive: true, isDeleted: false },
    select: {
      id: true,
      name: true,
      unitCost: true,
      saleRate: true,
      isCylinder: true,
      sortOrder: true,
      minStock: true,
      maxStock: true,
    },
  });
  const products = sortCatalogProducts(rawProducts);
  const productIdSet = new Set(products.map((p) => p.id));
  const nameToIdMap = new Map(products.map((p) => [p.name.trim().toLowerCase(), p.id]));
  const cylinderProducts = products.filter((p) => p.isCylinder);
  const singleCylinderFallback = cylinderProducts.length === 1 ? cylinderProducts[0] : null;

  // 2. Fetch DailyStockRegister snapshot + all movements up to dayEnd in parallel
  const [
    registerRecord,
    godownMovementsUpToDayEnd,
    approvedGodownRecordsUpToDayEnd,
    tripLogsToday,
    countRequestsToday,
    deliveriesUpToDayEnd,
    commercialSalesUpToDayEnd,
    officeTxnsUpToDayEnd,
    agencyUsers,
    dailyExpensesToday,
    employeeClosingsToday,
    allStaffAdvances,
  ] = await Promise.all([
    prisma.dailyStockRegister.findFirst({
      where: { agencyId, date: dayStart },
    }),
    prisma.godownInventory.findMany({
      where: {
        agencyId,
        date: { lte: dayEnd },
      },
      select: {
        id: true,
        date: true,
        moveType: true,
        stockType: true,
        productId: true,
        productName: true,
        qty: true,
        batchNo: true,
        godownRecordId: true,
        notes: true,
      },
    }),
    prisma.godownRecord.findMany({
      where: {
        agencyId,
        entryDate: { lte: dayEnd },
        isDeleted: false,
        status: "APPROVED",
      },
      select: {
        id: true,
        entryDate: true,
        filledCylindersReceived: true,
        emptyCylindersReturned: true,
        items: true,
      },
    }),
    prisma.vehicleTripLog.findMany({
      where: {
        agencyId,
        date: { gte: dayStart, lte: dayEnd },
        isDeleted: false,
      },
      include: {
        vehicle: {
          select: {
            id: true,
            vehicleNo: true,
            vehicleName: true,
            assignedToId: true,
            assignedTo: { select: { id: true, name: true } },
          },
        },
      },
    }),
    prisma.deliveryCountRequest.findMany({
      where: {
        agencyId,
        date: { gte: dayStart, lte: dayEnd },
        status: { in: ["FULFILLED", "APPROVED"] },
      },
      include: {
        requestedBy: { select: { id: true, name: true } },
      },
    }),
    prisma.deliveryRecord.findMany({
      where: {
        agencyId,
        date: { lte: dayEnd },
        status: "DELIVERED",
      },
      include: {
        product: { select: { id: true, name: true, isCylinder: true, saleRate: true } },
        deliveredBy: { select: { id: true, name: true } },
        customer: { select: { id: true, name: true, type: true } },
      },
    }),
    prisma.commercialSale.findMany({
      where: {
        agencyId,
        date: { lte: dayEnd },
      },
      select: {
        id: true,
        date: true,
        productId: true,
        productName: true,
        qty: true,
      },
    }),
    prisma.officeTransaction.findMany({
      where: {
        agencyId,
        date: { lte: dayEnd },
      },
      select: {
        id: true,
        date: true,
        type: true,
        inventoryId: true,
        productName: true,
        qty: true,
      },
    }),
    prisma.user.findMany({
      where: { agencyId, isActive: true },
      select: { id: true, name: true, role: true, phone: true },
      orderBy: { name: "asc" },
    }),
    prisma.expense.findMany({
      where: {
        agencyId,
        date: { gte: dayStart, lte: dayEnd },
      },
      include: {
        addedBy: { select: { name: true } },
      },
    }),
    prisma.dailyClosingEmployee.findMany({
      where: {
        agencyId,
        dailyClosing: {
          date: { gte: dayStart, lte: dayEnd },
        },
      },
      include: {
        deliveryBoy: {
          select: { id: true, name: true, phone: true },
        },
        dailyClosing: {
          select: { id: true, status: true, managerApprovedAt: true, adminApprovedAt: true },
        },
      },
      orderBy: {
        deliveryBoy: { name: "asc" },
      },
    }),
    prisma.salaryAdvance.findMany({
      where: {
        agencyId,
        status: { in: ["PENDING", "PARTIAL"] },
      },
      select: { employeeId: true, balanceAmount: true },
    }),
  ]);

  // 3. Initialize one Stock Register column per active catalog Product
  const productMap = new Map<string, CylinderCategorySummary>();
  for (const p of products) {
    productMap.set(p.id, {
      categoryKey: p.id,
      label: p.name,
      isCylinder: p.isCylinder,
      openingFull: 0,
      openingEmpty: 0,
      loadReceivedFull: 0,
      loadReceivedEmpty: 0,
      deliveredQty: 0,
      ncTvQty: 0,
      emptiesReceived: 0,
      closingFull: 0,
      closingEmpty: 0,
      minStock: p.minStock && p.minStock > 0 ? p.minStock : undefined,
      maxStock: p.maxStock && p.maxStock > 0 ? p.maxStock : undefined,
    });
  }

  // Track running opening totals (prior to dayStart, plus starting stock on or before dayEnd)
  const openFullMap = new Map<string, number>();
  const openEmptyMap = new Map<string, number>();
  const addOpenFull = (pid: string, delta: number) =>
    openFullMap.set(pid, (openFullMap.get(pid) ?? 0) + delta);
  const addOpenEmpty = (pid: string, delta: number) =>
    openEmptyMap.set(pid, (openEmptyMap.get(pid) ?? 0) + delta);

  // 3a. GodownInventory (starting stock + standalone manual godown entries; skip plant mirrors)
  for (const gm of godownMovementsUpToDayEnd) {
    const pid = resolveProductId(
      { productId: gm.productId, productName: gm.productName },
      productIdSet,
      nameToIdMap
    );
    if (!pid) continue;
    const cat = productMap.get(pid);
    if (!cat) continue;

    if (isPlantMirrorMovement(gm)) continue;

    const isEmpty = gm.stockType === "EMPTY" || gm.batchNo === "EMPTY_STARTING";
    const isStart = isStartingBatch(gm.batchNo);
    const isBeforeToday = gm.date < dayStart;

    if (isStart) {
      // Starting stock set for today or earlier belongs in Opening Stock
      if (isEmpty) {
        if (cat.isCylinder && gm.moveType === "RECEIVED") addOpenEmpty(pid, gm.qty);
      } else {
        if (gm.moveType === "RECEIVED") addOpenFull(pid, gm.qty);
      }
      continue;
    }

    if (isBeforeToday) {
      if (isEmpty) {
        if (cat.isCylinder) {
          if (gm.moveType === "RECEIVED") addOpenEmpty(pid, gm.qty);
          else addOpenEmpty(pid, -gm.qty);
        }
      } else {
        // Manual RECEIVED adds to full stock; DISPATCHED to office stays inside agency
        if (gm.moveType === "RECEIVED") addOpenFull(pid, gm.qty);
      }
    } else {
      // Today's manual standalone godown movements
      if (isEmpty) {
        if (cat.isCylinder) {
          if (gm.moveType === "RECEIVED") cat.emptiesReceived += gm.qty;
          else cat.loadReceivedEmpty += gm.qty;
        }
      } else {
        if (gm.moveType === "RECEIVED") cat.loadReceivedFull += gm.qty;
      }
    }
  }

  // 3b. Approved Plant Truck Receipts & Empty Returns (GodownRecord)
  for (const gr of approvedGodownRecordsUpToDayEnd) {
    const parsed = parseGodownRecordItems(gr, singleCylinderFallback);
    const raw: any =
      typeof gr.items === "string"
        ? (() => {
            try {
              return JSON.parse(gr.items);
            } catch {
              return null;
            }
          })()
        : gr.items;
    const exitDate = raw?.exitDate ? new Date(raw.exitDate) : gr.entryDate;

    const entryIsBeforeToday = gr.entryDate < dayStart;
    const exitIsBeforeToday = exitDate < dayStart;
    const exitIsOnOrBeforeToday = exitDate <= dayEnd;

    for (const it of parsed.entryItems) {
      const pid = resolveProductId(it, productIdSet, nameToIdMap);
      if (!pid) continue;
      const cat = productMap.get(pid);
      if (!cat) continue;
      if (entryIsBeforeToday) addOpenFull(pid, it.qty);
      else cat.loadReceivedFull += it.qty;
    }

    if (exitIsOnOrBeforeToday) {
      for (const it of parsed.exitItems) {
        const pid = resolveProductId(it, productIdSet, nameToIdMap);
        if (!pid) continue;
        const cat = productMap.get(pid);
        if (!cat || !cat.isCylinder) continue;
        if (exitIsBeforeToday) addOpenEmpty(pid, -it.qty);
        else cat.loadReceivedEmpty += it.qty;
      }
    }
  }

  // 3c. Customer Deliveries (split prior vs today)
  const deliveryRecordsToday: typeof deliveriesUpToDayEnd = [];
  for (const dr of deliveriesUpToDayEnd) {
    const pid = resolveProductId(
      { productId: dr.productId, productName: dr.product?.name ?? dr.productName },
      productIdSet,
      nameToIdMap
    );
    if (!pid) continue;
    const cat = productMap.get(pid);
    if (!cat) continue;

    if (dr.date < dayStart) {
      addOpenFull(pid, -(dr.deliveredQty || 0));
      if (cat.isCylinder) addOpenEmpty(pid, dr.returnedQty || 0);
    } else {
      deliveryRecordsToday.push(dr);
      cat.deliveredQty += dr.deliveredQty || 0;
      if (cat.isCylinder) cat.emptiesReceived += dr.returnedQty || 0;
    }
  }

  // 3d. Commercial Sales (split prior vs today)
  for (const cs of commercialSalesUpToDayEnd) {
    const pid = resolveProductId(
      { productId: cs.productId, productName: cs.productName },
      productIdSet,
      nameToIdMap
    );
    if (!pid) continue;
    const cat = productMap.get(pid);
    if (!cat) continue;

    if (cs.date < dayStart) {
      addOpenFull(pid, -(cs.qty || 0));
    } else {
      cat.deliveredQty += cs.qty || 0;
    }
  }

  // 3e. Office Counter Transactions (Refills, New Connections, Accessories)
  for (const ot of officeTxnsUpToDayEnd) {
    const pid = resolveProductId(
      { productId: ot.inventoryId, productName: ot.productName },
      productIdSet,
      nameToIdMap
    );
    if (!pid) continue;
    const cat = productMap.get(pid);
    if (!cat) continue;
    const qty = ot.qty || 0;

    if (ot.date < dayStart) {
      addOpenFull(pid, -qty);
      if (cat.isCylinder && ot.type === "CYLINDER_REFILL") {
        addOpenEmpty(pid, qty);
      }
    } else {
      if (ot.type === "NEW_CONNECTION") {
        cat.ncTvQty += qty;
      } else if (ot.type === "CYLINDER_REFILL") {
        cat.deliveredQty += qty;
        if (cat.isCylinder) cat.emptiesReceived += qty;
      } else {
        // Accessories / Other linked product sales
        cat.deliveredQty += qty;
      }
    }
  }

  // 4. Finalize Opening, Closing, Physical Audit & Stock Limits per product
  const physicalMap = (registerRecord?.physicalStock as any) || {};
  const savedLimits = (registerRecord?.stockLimits as any) || {};

  for (const p of products) {
    const cat = productMap.get(p.id)!;
    cat.openingFull = Math.max(0, openFullMap.get(p.id) ?? 0);
    cat.openingEmpty = cat.isCylinder ? Math.max(0, openEmptyMap.get(p.id) ?? 0) : 0;

    cat.closingFull = Math.max(
      0,
      cat.openingFull + cat.loadReceivedFull - cat.deliveredQty - cat.ncTvQty
    );
    cat.closingEmpty = cat.isCylinder
      ? Math.max(0, cat.openingEmpty + cat.emptiesReceived - cat.loadReceivedEmpty)
      : 0;

    // Physical Stock audit lookup (keyed by productId, fallback to legacy categoryKey)
    const legacyKey = legacyCategoryKeyForName(p.name);
    const savedPhys = physicalMap[p.id] ?? physicalMap[legacyKey];
    if (savedPhys) {
      cat.physicalFull = Number(savedPhys.full ?? cat.closingFull);
      cat.physicalEmpty = cat.isCylinder
        ? Number(savedPhys.empty ?? cat.closingEmpty)
        : 0;
      cat.diffFull = (cat.physicalFull ?? 0) - cat.closingFull;
      cat.diffEmpty = cat.isCylinder
        ? (cat.physicalEmpty ?? 0) - cat.closingEmpty
        : 0;
    }

    const savedLim = savedLimits[p.id] ?? savedLimits[legacyKey];
    if (savedLim) {
      if (savedLim.minStock !== undefined && (cat.minStock === undefined || cat.minStock === 0)) {
        cat.minStock = Number(savedLim.minStock) || undefined;
      }
      if (savedLim.maxStock !== undefined && (cat.maxStock === undefined || cat.maxStock === 0)) {
        cat.maxStock = Number(savedLim.maxStock) || undefined;
      }
    }

    if (cat.minStock !== undefined && cat.minStock > 0 && cat.closingFull < cat.minStock) {
      cat.stockStatus = "LOW";
    } else if (cat.maxStock !== undefined && cat.maxStock > 0 && cat.closingFull > cat.maxStock) {
      cat.stockStatus = "OVERSTOCK";
    } else {
      cat.stockStatus = "NORMAL";
    }
  }

  // 5. Calculate Staff Empty Cylinder Tally (खाली जमा-बाकी) from real trips and deliveries
  const staffBalances: StaffStockBalance[] = agencyUsers
    .filter((u) => ["DELIVERY_BOY", "STAFF", "MANAGER"].includes(u.role))
    .map((staff) => {
      let totalIssued = 0;
      let unsoldReturned = 0;
      let tripEmptyReturned = 0;
      let isAnyTripReturned = false;
      const prodBreakdown: Record<string, { issued: number; delivered: number; returned: number }> = {};

      const staffTrips = tripLogsToday.filter(
        (t) => t.vehicle?.assignedToId === staff.id || t.recordedById === staff.id
      );

      staffTrips.forEach((t) => {
        totalIssued += Number(t.cylindersLoaded || 0);
        if (t.tripStatus === "RETURNED" || t.tripStatus === "PARTIAL_RETURN") {
          isAnyTripReturned = true;
          unsoldReturned += Number(t.cylindersReturned || 0);
          tripEmptyReturned += Number(t.cylindersDelivered || 0);
        }

        let tItems: any = t.items;
        if (typeof tItems === "string") {
          try {
            tItems = JSON.parse(tItems);
          } catch {}
        }
        if (Array.isArray(tItems)) {
          tItems.forEach((it: any) => {
            const pName = it.productName || "Cylinder";
            if (!prodBreakdown[pName]) {
              prodBreakdown[pName] = { issued: 0, delivered: 0, returned: 0 };
            }
            prodBreakdown[pName].issued += Number(it.loaded || 0);
            if (t.tripStatus === "RETURNED" || t.tripStatus === "PARTIAL_RETURN") {
              prodBreakdown[pName].returned += Number(it.emptyReturned || 0);
            }
          });
        }
      });

      if (totalIssued === 0) {
        const staffReqs = countRequestsToday.filter((r) => r.requestedById === staff.id);
        staffReqs.forEach((r) => {
          totalIssued += Number(r.totalLoaded || r.totalRequested || 0);
          let fItems: any = r.fulfilledItems;
          if (typeof fItems === "string") {
            try {
              fItems = JSON.parse(fItems);
            } catch {}
          }
          if (Array.isArray(fItems)) {
            fItems.forEach((it: any) => {
              const pName = it.productName || "Cylinder";
              if (!prodBreakdown[pName]) {
                prodBreakdown[pName] = { issued: 0, delivered: 0, returned: 0 };
              }
              prodBreakdown[pName].issued += Number(it.loadedQty || 0);
            });
          }
        });
      }

      let delivered = 0;
      let deliveryEmpties = 0;

      deliveryRecordsToday
        .filter((d) => d.deliveredById === staff.id)
        .forEach((d) => {
          const pName = d.product?.name || "Cylinder";
          if (!prodBreakdown[pName]) {
            prodBreakdown[pName] = { issued: 0, delivered: 0, returned: 0 };
          }
          delivered += d.deliveredQty;
          deliveryEmpties += d.returnedQty;
          prodBreakdown[pName].delivered += d.deliveredQty;
          if (!isAnyTripReturned) {
            prodBreakdown[pName].returned += d.returnedQty;
          }
        });

      if (totalIssued === 0 && delivered > 0) {
        totalIssued = delivered;
        Object.keys(prodBreakdown).forEach((pName) => {
          if (prodBreakdown[pName].issued === 0) {
            prodBreakdown[pName].issued = prodBreakdown[pName].delivered;
          }
        });
      }

      const effectiveEmptiesReturned = tripEmptyReturned > 0 ? tripEmptyReturned : deliveryEmpties;

      const pendingWithStaff = isAnyTripReturned
        ? Math.max(0, totalIssued - (delivered + unsoldReturned))
        : Math.max(0, totalIssued - delivered);

      return {
        staffId: staff.id,
        staffName: staff.name,
        openingEmptyBalance: 0,
        cylindersIssuedToday: totalIssued,
        cylindersDeliveredToday: delivered,
        emptiesReturnedToday: effectiveEmptiesReturned,
        pendingWithStaff,
        breakdownByProduct: prodBreakdown,
      };
    })
    .filter(
      (s) =>
        s.cylindersIssuedToday > 0 ||
        s.cylindersDeliveredToday > 0 ||
        s.emptiesReturnedToday > 0 ||
        s.pendingWithStaff > 0
    );

  // 6. Cash Notes & Denomination Data
  const savedCashNotes = (registerRecord?.cashNotes as any) || {
    n2000: 0,
    n500: 0,
    n200: 0,
    n100: 0,
    n50: 0,
    n20: 0,
    n10: 0,
    coins: 0,
    total: 0,
  };

  // 7. Delivery Boy Daily Closings & Cash/Udhari Reconciliation for today
  const staffUdhariBalanceMap = new Map<string, number>();
  allStaffAdvances.forEach((a) => {
    staffUdhariBalanceMap.set(
      a.employeeId,
      (staffUdhariBalanceMap.get(a.employeeId) || 0) + (a.balanceAmount || 0)
    );
  });

  const deliveryBoyUdhariSummary: DeliveryBoyUdhariRecord[] = employeeClosingsToday.map((ec) => {
    const expectedCash = ec.expectedTotal - ec.onlineAmount - ec.udhariAmount;
    return {
      id: ec.id,
      dailyClosingId: ec.dailyClosingId,
      deliveryBoyId: ec.deliveryBoyId,
      deliveryBoyName: ec.deliveryBoy?.name || "Staff",
      deliveryBoyPhone: ec.deliveryBoy?.phone || null,
      isOfficeSale: ec.isOfficeSale,
      totalDelivered: ec.totalDelivered,
      returnedQty: ec.returnedQty,
      expectedTotal: ec.expectedTotal,
      onlineAmount: ec.onlineAmount,
      customerUdhari: ec.udhariAmount,
      expectedCash,
      actualCashGiven: ec.actualCashGiven,
      shortageAmount: ec.shortageAmount,
      excessAmount: ec.excessAmount,
      shortageAddedToUdhari: ec.shortageAddedToUdhari,
      submissionStatus: ec.submissionStatus,
      submittedAt: ec.submittedAt ? ec.submittedAt.toISOString() : null,
      managerVerifiedAt: ec.managerVerifiedAt ? ec.managerVerifiedAt.toISOString() : null,
      adminConfirmedAt: ec.adminConfirmedAt ? ec.adminConfirmedAt.toISOString() : null,
      totalOutstandingUdhari: staffUdhariBalanceMap.get(ec.deliveryBoyId) || 0,
      notes: ec.notes,
      dailyClosingStatus: ec.dailyClosing.status,
    };
  });

  return {
    date: normalizedDate,
    registerRecord: registerRecord
      ? {
          id: registerRecord.id,
          status: registerRecord.status,
          notes: registerRecord.notes,
          cashNotes: savedCashNotes,
          physicalStock: physicalMap,
        }
      : null,
    products,
    categories: Array.from(productMap.values()),
    staffBalances,
    cashNotes: savedCashNotes,
    deliveryBoyUdhariSummary,
    expenses: dailyExpensesToday.map((e) => ({
      id: e.id,
      description: e.description,
      amount: e.amount,
      category: e.category,
      addedByName: e.addedBy.name,
    })),
  };
}

export async function saveDailyStockAudit(payload: {
  date: string;
  cashNotes?: Record<string, number>;
  physicalStock?: Record<string, { full: number; empty: number }>;
  stockLimits?: Record<string, { minStock: number; maxStock: number }>;
  notes?: string;
  status?: string;
}) {
  const session = await getSession();
  if (!session || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const agencyId = session.agencyId;
  const { dayStart } = getLocalDayBounds(payload.date);

  try {
    const record = await prisma.dailyStockRegister.upsert({
      where: {
        agencyId_date: {
          agencyId,
          date: dayStart,
        },
      },
      create: {
        agencyId,
        date: dayStart,
        cashNotes: payload.cashNotes || {},
        physicalStock: payload.physicalStock || {},
        stockLimits: payload.stockLimits || undefined,
        notes: payload.notes || null,
        status: payload.status || "OPEN",
        submittedById: session.userId,
      },
      update: {
        cashNotes: payload.cashNotes || {},
        physicalStock: payload.physicalStock || {},
        ...(payload.stockLimits ? { stockLimits: payload.stockLimits } : {}),
        notes: payload.notes || null,
        status: payload.status || "OPEN",
        submittedById: session.userId,
      },
    });

    revalidatePath("/stock");
    revalidatePath("/admin/stock");
    revalidatePath("/manager/stock");
    revalidatePath("/godown-keeper/stock");
    revalidatePath("/staff/stock");

    return { success: true, record };
  } catch (err: any) {
    console.error("saveDailyStockAudit error:", err);
    return { error: err?.message || "Failed to save stock audit record" };
  }
}

export async function updateAgencyStockLimits(
  limits: Record<string, { minStock: number; maxStock: number }>,
  dateStr?: string
) {
  const session = await getSession();
  if (!session || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  if (!["ADMIN", "MANAGER"].includes(session.role)) {
    return {
      error:
        "Only agency owner or manager can set stock limits (केवळ एजन्सी मालक किंवा व्यवस्थापक मर्यादा सेट करू शकतात)",
    };
  }

  const agencyId = session.agencyId;
  const { dayStart } = getLocalDayBounds(dateStr || new Date());

  try {
    const agencyProducts = await prisma.product.findMany({
      where: {
        agencyId,
        isDeleted: false,
      },
      select: {
        id: true,
        name: true,
      },
    });
    const productIds = new Set(agencyProducts.map((p) => p.id));

    for (const [key, lim] of Object.entries(limits)) {
      const minStock = Math.max(0, Number(lim.minStock) || 0);
      const maxStock = Math.max(0, Number(lim.maxStock) || 0);

      if (productIds.has(key)) {
        await prisma.product.update({
          where: { id: key, agencyId },
          data: { minStock, maxStock },
        });
      }
    }

    await prisma.dailyStockRegister.upsert({
      where: {
        agencyId_date: {
          agencyId,
          date: dayStart,
        },
      },
      create: {
        agencyId,
        date: dayStart,
        stockLimits: limits,
        submittedById: session.userId,
      },
      update: {
        stockLimits: limits,
      },
    });

    revalidatePath("/stock");
    revalidatePath("/admin/stock");
    revalidatePath("/manager/stock");
    revalidatePath("/godown-keeper/stock");
    revalidatePath("/staff/stock");

    return { success: true };
  } catch (err: any) {
    console.error("updateAgencyStockLimits error:", err);
    return { error: err?.message || "Failed to update stock limits" };
  }
}
