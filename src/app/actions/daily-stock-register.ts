"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { authorize, toSession, getAuthorizedSession } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import {
  getAgencyStockWithRegisterBreakdown,
  getLocalDayBounds,
  sortCatalogProducts,
} from "@/lib/stock-accounting";
import { reconcileStaffDay } from "@/lib/cylinder-reconciliation";
import { businessDate, firstError, payloadBoundsError } from "@/lib/validation/common";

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
  vehicleLoadedToday?: number;
  vehicleUnsoldReturnedToday?: number;
  customerPendingToday?: number;
  damagedToday?: number;
  shortCylindersToday?: number;
}

export interface StaffStockBalance {
  staffId: string;
  staffName: string;
  openingEmptyBalance: number;
  cylindersIssuedToday: number;
  cylindersDeliveredToday: number;
  fullReturnedToday: number;
  emptiesReturnedToday: number;
  customerPendingToday: number;
  damagedToday: number;
  shortCylindersToday: number;
  pendingWithStaff: number;
  closingStatus?: string | null;
  breakdownByProduct: Record<
    string,
    {
      issued: number;
      delivered: number;
      fullReturned: number;
      returned: number;
      customerPending: number;
      damaged: number;
      short: number;
    }
  >;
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
  const session = await getAuthorizedSession("stock", "read");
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

  // 2. Fetch DailyStockRegister snapshot + unified stock breakdown + today's operational tables in parallel
  const [
    registerRecord,
    stockSnapshot,
    tripLogsToday,
    countRequestsToday,
    deliveryRecordsToday,
    closingsToday,
    agencyUsers,
    dailyExpensesToday,
    employeeClosingsToday,
    allStaffAdvances,
  ] = await Promise.all([
    prisma.dailyStockRegister.findFirst({
      where: { agencyId, date: dayStart },
    }),
    getAgencyStockWithRegisterBreakdown(agencyId, normalizedDate),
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
        date: { gte: dayStart, lte: dayEnd },
        status: "DELIVERED",
      },
      include: {
        product: { select: { id: true, name: true, isCylinder: true, saleRate: true } },
        deliveredBy: { select: { id: true, name: true } },
        customer: { select: { id: true, name: true, type: true } },
      },
    }),
    prisma.cylinderClosing.findMany({
      where: { agencyId, dateKey: normalizedDate },
      include: { items: { orderBy: { createdAt: "asc" } } },
      orderBy: [{ tripNumber: "asc" }, { createdAt: "asc" }],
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

  // 3. Build one Stock Register column per active catalog Product from unified stock accounting
  const productMap = new Map<string, CylinderCategorySummary>();
  const physicalMap = (registerRecord?.physicalStock as any) || {};
  const savedLimits = (registerRecord?.stockLimits as any) || {};

  for (const p of products) {
    const snap = stockSnapshot.byProductId[p.id];
    const cat: CylinderCategorySummary = {
      categoryKey: p.id,
      label: p.name,
      isCylinder: p.isCylinder,
      openingFull: snap?.openingFull ?? 0,
      openingEmpty: snap?.openingEmpty ?? 0,
      loadReceivedFull: snap?.loadReceivedFull ?? 0,
      loadReceivedEmpty: snap?.loadReceivedEmpty ?? 0,
      deliveredQty: snap?.deliveredQty ?? 0,
      ncTvQty: snap?.ncTvQty ?? 0,
      emptiesReceived: snap?.emptiesReceived ?? 0,
      closingFull: snap?.closingFull ?? 0,
      closingEmpty: snap?.closingEmpty ?? 0,
      minStock: p.minStock && p.minStock > 0 ? p.minStock : undefined,
      maxStock: p.maxStock && p.maxStock > 0 ? p.maxStock : undefined,
    };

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

    productMap.set(p.id, cat);
  }

  // 5. Calculate Staff Empty & Short Cylinder Tally (खाली जमा-बाकी व शॉर्ट सिलेंडर)
  const productNameById = new Map(products.map((p) => [p.id, p.name]));
  const fallbackProduct = products.find((p) => p.isCylinder) || products[0] || null;
  const prodStatsMap = new Map<
    string,
    {
      vehicleLoaded: number;
      vehicleUnsoldReturned: number;
      customerPending: number;
      damaged: number;
      short: number;
    }
  >();

  const staffBalances: StaffStockBalance[] = agencyUsers
    .filter((u) => ["DELIVERY_BOY", "STAFF", "MANAGER"].includes(u.role))
    .map((staff) => {
      const staffTrips = tripLogsToday.filter(
        (t) => t.vehicle?.assignedToId === staff.id || t.recordedById === staff.id
      );
      const staffReqs =
        staffTrips.length === 0
          ? countRequestsToday.filter((r) => r.requestedById === staff.id)
          : [];
      const staffDeliveries = deliveryRecordsToday.filter((d) => d.deliveredById === staff.id);
      const staffClosings = closingsToday.filter((c) => c.deliveryBoyId === staff.id);

      const reconciled = reconcileStaffDay({
        staffId: staff.id,
        trips: staffTrips,
        countRequests: staffReqs,
        deliveries: staffDeliveries,
        closings: staffClosings,
        fallbackProduct,
        productNameById,
      });

      const hasVehicleLoad = reconciled.loadedQty > 0;
      const effectiveIssued = hasVehicleLoad ? reconciled.loadedQty : reconciled.deliveredQty;
      const effectiveShort = hasVehicleLoad && reconciled.hasReturnedTripOrClosing ? reconciled.shortQty : 0;

      const prodBreakdown: StaffStockBalance["breakdownByProduct"] = {};
      for (const p of reconciled.products) {
        const effPAllocated = hasVehicleLoad ? p.loadedQty : p.deliveredQty;
        const effPShort = hasVehicleLoad && reconciled.hasReturnedTripOrClosing ? p.shortQty : 0;
        prodBreakdown[p.productName] = {
          issued: effPAllocated,
          delivered: p.deliveredQty,
          fullReturned: p.unsoldReturnedQty,
          returned: p.emptyReturnedQty,
          customerPending: p.customerEmptyPendingQty,
          damaged: p.damagedQty,
          short: effPShort,
        };

        if (hasVehicleLoad || p.customerEmptyPendingQty > 0 || p.damagedQty > 0) {
          const cur = prodStatsMap.get(p.productId) || {
            vehicleLoaded: 0,
            vehicleUnsoldReturned: 0,
            customerPending: 0,
            damaged: 0,
            short: 0,
          };
          cur.vehicleLoaded += p.loadedQty;
          cur.vehicleUnsoldReturned += p.unsoldReturnedQty;
          cur.customerPending += p.customerEmptyPendingQty;
          cur.damaged += p.damagedQty;
          cur.short += effPShort;
          prodStatsMap.set(p.productId, cur);
        }
      }

      const pendingWithStaff = hasVehicleLoad
        ? Math.max(0, effectiveShort > 0 ? effectiveShort : 0)
        : 0;

      return {
        staffId: staff.id,
        staffName: staff.name,
        openingEmptyBalance: 0,
        cylindersIssuedToday: effectiveIssued,
        cylindersDeliveredToday: reconciled.deliveredQty,
        fullReturnedToday: reconciled.unsoldReturnedQty,
        emptiesReturnedToday: reconciled.emptyReturnedQty,
        customerPendingToday: reconciled.customerEmptyPendingQty,
        damagedToday: reconciled.damagedQty,
        shortCylindersToday: effectiveShort,
        pendingWithStaff,
        closingStatus: reconciled.closingStatus,
        breakdownByProduct: prodBreakdown,
      };
    })
    .filter(
      (s) =>
        s.cylindersIssuedToday > 0 ||
        s.cylindersDeliveredToday > 0 ||
        s.fullReturnedToday > 0 ||
        s.emptiesReturnedToday > 0 ||
        s.customerPendingToday > 0 ||
        s.shortCylindersToday !== 0 ||
        s.pendingWithStaff > 0
    );

  // Merge product-level short/unsold/pending stats back onto productMap categories
  for (const [pId, stats] of prodStatsMap.entries()) {
    const cat = productMap.get(pId);
    if (cat) {
      cat.vehicleLoadedToday = stats.vehicleLoaded;
      cat.vehicleUnsoldReturnedToday = stats.vehicleUnsoldReturned;
      cat.customerPendingToday = stats.customerPending;
      cat.damagedToday = stats.damaged;
      cat.shortCylindersToday = stats.short;
    }
  }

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

/** Every number inside cashNotes / physicalStock / stockLimits must be ≥ 0. */
function stockAuditNumbersError(payload: {
  cashNotes?: unknown;
  physicalStock?: unknown;
  stockLimits?: unknown;
}): string | null {
  const check = (v: unknown, path: string): string | null => {
    if (typeof v === "number") return v < 0 ? `${path}: cannot be negative` : null;
    if (v && typeof v === "object") {
      for (const [k, child] of Object.entries(v)) {
        const e = check(child, `${path}.${k}`);
        if (e) return e;
      }
    }
    return null;
  };
  return (
    check(payload.cashNotes, "cashNotes") ??
    check(payload.physicalStock, "physicalStock") ??
    check(payload.stockLimits, "stockLimits")
  );
}

export async function saveDailyStockAudit(payload: {
  date: string;
  cashNotes?: Record<string, number>;
  physicalStock?: Record<string, { full: number; empty: number }>;
  stockLimits?: Record<string, { minStock: number; maxStock: number }>;
  notes?: string;
  status?: string;
}) {
  // Server-side authorization (fresh DB role/agency + RBAC overrides).
  const auth = await authorize({ permission: ["stock", "create"] });
  if (!auth.ok) return { error: auth.error };
  const session = toSession(auth.ctx);

  const agencyId = session.agencyId;

  // ── Input bounds: counts/amounts finite & non-negative, sane sizes ────────
  const boundsError = payloadBoundsError(payload, { maxArray: 200 }) ?? stockAuditNumbersError(payload);
  if (boundsError) return { error: boundsError };
  const dateCheck = businessDate.safeParse(payload.date);
  if (!dateCheck.success) return { error: firstError(dateCheck.error) };
  if (payload.notes != null && (typeof payload.notes !== "string" || payload.notes.length > 2000)) {
    return { error: "Notes must be at most 2000 characters" };
  }
  const requested = payload.status ?? "OPEN";
  if (!["OPEN", "CLOSED", "VERIFIED"].includes(requested)) return { error: "Invalid status" };

  // ── Workflow: only ADMIN / MANAGER verify, edit a verified day, or set limits
  const canVerify = session.role === "ADMIN" || session.role === "MANAGER";
  const status = requested === "VERIFIED" && !canVerify ? "CLOSED" : requested;
  const stockLimits = canVerify ? payload.stockLimits : undefined;

  const { dayStart } = getLocalDayBounds(payload.date);
  const current = await prisma.dailyStockRegister.findUnique({
    where: { agencyId_date: { agencyId, date: dayStart } },
    select: { status: true },
  });
  if (current?.status === "VERIFIED" && !canVerify) {
    return { error: "This day's stock register is already verified and locked." };
  }
  payload = { ...payload, status, stockLimits };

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
    return { error: "Failed to save stock audit record" };
  }
}

export async function updateAgencyStockLimits(
  limits: Record<string, { minStock: number; maxStock: number }>,
  dateStr?: string
) {
  const session = await getAuthorizedSession("stock", "update");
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
