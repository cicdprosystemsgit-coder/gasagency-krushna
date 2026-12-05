"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getAuthorizedSession } from "@/lib/server/guard";
import { isPlantMirrorMovement, isStartingBatch, parseGodownRecordItems } from "@/lib/stock-accounting";

export interface ProductStockHistoryEvent {
  id: string;
  timestamp: string;
  type: string;
  typeLabel: string;
  stockCondition: "FILLED" | "EMPTY";
  sourceOrParty: string;
  quantityChange: number; // +ve for incoming/collected, -ve for outgoing/delivered/returned to plant
  notes: string;
  referenceId?: string;
}

export async function getProductStockMovementHistory(
  productId: string,
  dateFrom?: string,
  dateTo?: string
): Promise<{
  product?: { id: string; name: string; isCylinder: boolean; saleRate: number };
  events?: ProductStockHistoryEvent[];
  stats?: {
    totalLoadedIn: number;
    totalDelivered: number;
    totalReturnedEmpties: number;
    totalEmptiesToPlant: number;
    totalCancelled: number;
    totalOfficeSales: number;
    currentNetBalance: number;
    currentEmptyBalance: number;
  };
  error?: string;
}> {
  const session = await getAuthorizedSession("inventory", "read");
  if (!session || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const agencyId = session.agencyId;
  const product = await prisma.product.findFirst({
    where: { id: productId, agencyId },
    select: { id: true, name: true, isCylinder: true, saleRate: true },
  });

  if (!product) {
    return { error: "Product not found" };
  }

  const from = dateFrom ? new Date(dateFrom) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const to = dateTo ? new Date(dateTo) : new Date();
  from.setHours(0, 0, 0, 0);
  to.setHours(23, 59, 59, 999);

  // Fetch all movement sources for this product in parallel
  const [godownMovements, approvedGodownRecords, deliveries, commercialSales, officeTransactions] =
    await Promise.all([
      prisma.godownInventory.findMany({
        where: {
          agencyId,
          productId,
          date: { gte: from, lte: to },
        },
        include: {
          recordedBy: { select: { name: true } },
        },
        orderBy: { date: "desc" },
      }),
      prisma.godownRecord.findMany({
        where: {
          agencyId,
          isDeleted: false,
          status: "APPROVED",
          entryDate: { gte: from, lte: to },
        },
        include: {
          submittedBy: { select: { name: true } },
        },
        orderBy: { entryDate: "desc" },
      }),
      prisma.deliveryRecord.findMany({
        where: {
          agencyId,
          productId,
          date: { gte: from, lte: to },
        },
        include: {
          customer: { select: { name: true, phone: true } },
          deliveredBy: { select: { name: true } },
        },
        orderBy: { date: "desc" },
      }),
      prisma.commercialSale.findMany({
        where: {
          agencyId,
          productId,
          date: { gte: from, lte: to },
        },
        include: {
          customer: { select: { name: true } },
          addedBy: { select: { name: true } },
        },
        orderBy: { date: "desc" },
      }),
      prisma.officeTransaction.findMany({
        where: {
          agencyId,
          inventoryId: productId,
          date: { gte: from, lte: to },
        },
        include: {
          customer: { select: { name: true } },
          addedBy: { select: { name: true } },
        },
        orderBy: { date: "desc" },
      }),
    ]);

  const events: ProductStockHistoryEvent[] = [];

  let totalLoadedIn = 0;
  let totalDelivered = 0;
  let totalReturnedEmpties = 0;
  let totalEmptiesToPlant = 0;
  let totalCancelled = 0;
  let totalOfficeSales = 0;
  let emptyStartOrManualIn = 0;
  let emptyManualOut = 0;

  // 1. Standalone GodownInventory movements (skip plant mirrors to avoid double-counting GodownRecord)
  godownMovements.forEach((gm) => {
    if (isPlantMirrorMovement(gm)) return;
    const isEmpty = gm.stockType === "EMPTY" || gm.batchNo === "EMPTY_STARTING";
    const isStart = isStartingBatch(gm.batchNo);

    if (isEmpty) {
      if (gm.moveType === "RECEIVED") {
        emptyStartOrManualIn += gm.qty;
        events.push({
          id: `gm-${gm.id}`,
          timestamp: gm.date.toISOString(),
          type: isStart ? "STARTING_STOCK" : "EMPTY_IN",
          typeLabel: isStart ? "Initial Empty Stock" : "Empty Stock Received",
          stockCondition: "EMPTY",
          sourceOrParty: `Godown (${gm.recordedBy?.name ?? "Staff"})`,
          quantityChange: gm.qty,
          notes: gm.notes ?? "Empty cylinders received",
          referenceId: gm.id,
        });
      } else {
        emptyManualOut += gm.qty;
        events.push({
          id: `gm-${gm.id}`,
          timestamp: gm.date.toISOString(),
          type: "EMPTY_OUT",
          typeLabel: "Empty Cylinders Dispatched",
          stockCondition: "EMPTY",
          sourceOrParty: `Godown (${gm.recordedBy?.name ?? "Staff"})`,
          quantityChange: -gm.qty,
          notes: gm.notes ?? "Empty cylinders dispatched",
          referenceId: gm.id,
        });
      }
      return;
    }

    if (gm.moveType === "RECEIVED") {
      totalLoadedIn += gm.qty;
      events.push({
        id: `gm-${gm.id}`,
        timestamp: gm.date.toISOString(),
        type: isStart ? "STARTING_STOCK" : "LOAD_RECEIVED",
        typeLabel: isStart ? "Initial Filled Stock" : "Godown Stock Received",
        stockCondition: "FILLED",
        sourceOrParty: gm.invoiceNo ? `Invoice #${gm.invoiceNo}` : `Godown (${gm.recordedBy?.name ?? "Staff"})`,
        quantityChange: gm.qty,
        notes: gm.notes ?? (gm.batchNo ? `Batch: ${gm.batchNo}` : "Godown stock receipt"),
        referenceId: gm.id,
      });
    } else {
      events.push({
        id: `gm-${gm.id}`,
        timestamp: gm.date.toISOString(),
        type: "OFFICE_DISPATCH",
        typeLabel: "Transferred to Office Counter",
        stockCondition: "FILLED",
        sourceOrParty: `Office Counter (By ${gm.recordedBy?.name ?? "Staff"})`,
        quantityChange: -gm.qty,
        notes: gm.notes ?? "Transferred from godown to office counter",
        referenceId: gm.id,
      });
    }
  });

  // 2. Approved Plant Truck Receipts & Empty Returns
  approvedGodownRecords.forEach((gr) => {
    const parsed = parseGodownRecordItems(gr, null);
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

    const matchedIn = parsed.entryItems
      .filter((it) => it.productId === productId || it.productName?.trim().toLowerCase() === product.name.trim().toLowerCase())
      .reduce((s, it) => s + it.qty, 0);

    if (matchedIn > 0) {
      totalLoadedIn += matchedIn;
      events.push({
        id: `gr-in-${gr.id}`,
        timestamp: gr.entryDate.toISOString(),
        type: "TRUCK_RECEIVED",
        typeLabel: "Plant Truck Inward (Filled)",
        stockCondition: "FILLED",
        sourceOrParty: `Plant Truck (${gr.vehicleNo})`,
        quantityChange: matchedIn,
        notes: gr.ervNo ? `ERV #${gr.ervNo} · By ${gr.submittedBy?.name ?? "Staff"}` : `By ${gr.submittedBy?.name ?? "Staff"}`,
        referenceId: gr.id,
      });
    }

    if (product.isCylinder) {
      const matchedOut = parsed.exitItems
        .filter((it) => it.productId === productId || it.productName?.trim().toLowerCase() === product.name.trim().toLowerCase())
        .reduce((s, it) => s + it.qty, 0);

      if (matchedOut > 0) {
        totalEmptiesToPlant += matchedOut;
        const exitTs = raw?.exitDate ? new Date(raw.exitDate).toISOString() : gr.entryDate.toISOString();
        events.push({
          id: `gr-out-${gr.id}`,
          timestamp: exitTs,
          type: "EMPTY_RETURN_PLANT",
          typeLabel: "Empties Returned to Plant",
          stockCondition: "EMPTY",
          sourceOrParty: `Plant Truck (${gr.vehicleNo})`,
          quantityChange: -matchedOut,
          notes: gr.ervNo ? `ERV #${gr.ervNo} · Empty return` : "Empty cylinders returned to oil company",
          referenceId: gr.id,
        });
      }
    }
  });

  // 3. Deliveries & Cancellations
  deliveries.forEach((d) => {
    if (d.status === "DELIVERED") {
      totalDelivered += d.deliveredQty;
      totalReturnedEmpties += d.returnedQty;

      events.push({
        id: `del-${d.id}`,
        timestamp: d.date.toISOString(),
        type: "CUSTOMER_DELIVERY",
        typeLabel: "Customer Doorstep Delivery",
        stockCondition: "FILLED",
        sourceOrParty: `${d.customer?.name ?? "Customer"} (Delivered by ${d.deliveredBy?.name ?? "Staff"})`,
        quantityChange: -d.deliveredQty,
        notes: `Empties Returned: ${d.returnedQty} · Payment: ${d.paymentMode} (₹${d.cashCollected})`,
        referenceId: d.id,
      });
    } else if (d.status === "CANCELLED" || d.status === "UNDELIVERED") {
      totalCancelled += d.pendingQty || 1;
      events.push({
        id: `del-${d.id}`,
        timestamp: d.date.toISOString(),
        type: "DELIVERY_CANCELLED",
        typeLabel: "Delivery Cancelled / Returned to Godown",
        stockCondition: "FILLED",
        sourceOrParty: `${d.customer?.name ?? "Customer"} (${d.deliveredBy?.name ?? "Staff"})`,
        quantityChange: 0,
        notes: d.notes || "Customer unavailable / Order cancelled",
        referenceId: d.id,
      });
    }
  });

  // 4. Commercial Sales
  commercialSales.forEach((cs) => {
    totalDelivered += cs.qty;
    events.push({
      id: `cs-${cs.id}`,
      timestamp: cs.date.toISOString(),
      type: "COMMERCIAL_SALE",
      typeLabel: "Commercial Sale",
      stockCondition: "FILLED",
      sourceOrParty: `${cs.customer?.name ?? "Commercial Customer"} (By ${cs.addedBy?.name ?? "Staff"})`,
      quantityChange: -cs.qty,
      notes: `Rate: ₹${cs.rate} · Total: ₹${cs.amount}`,
      referenceId: cs.id,
    });
  });

  // 5. Office Transactions
  officeTransactions.forEach((ot) => {
    totalOfficeSales += ot.qty;
    if (product.isCylinder && ot.type === "CYLINDER_REFILL") {
      totalReturnedEmpties += ot.qty;
    }
    events.push({
      id: `ot-${ot.id}`,
      timestamp: ot.date.toISOString(),
      type: "COUNTER_SALE",
      typeLabel: `Counter Sale (${ot.type})`,
      stockCondition: "FILLED",
      sourceOrParty: ot.customer?.name
        ? `${ot.customer.name} (Counter)`
        : `Direct Counter (By ${ot.addedBy?.name ?? "Staff"})`,
      quantityChange: -ot.qty,
      notes: ot.description || `Rate: ₹${ot.unitRate} · Mode: ${ot.paymentMode}`,
      referenceId: ot.id,
    });
  });

  events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const currentNetBalance = Math.max(0, totalLoadedIn - totalDelivered - totalOfficeSales);
  const currentEmptyBalance = product.isCylinder
    ? Math.max(0, emptyStartOrManualIn + totalReturnedEmpties - totalEmptiesToPlant - emptyManualOut)
    : 0;

  return {
    product,
    events,
    stats: {
      totalLoadedIn,
      totalDelivered,
      totalReturnedEmpties,
      totalEmptiesToPlant,
      totalCancelled,
      totalOfficeSales,
      currentNetBalance,
      currentEmptyBalance,
    },
  };
}
