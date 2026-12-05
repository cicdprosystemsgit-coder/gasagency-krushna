"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getAuthorizedSession } from "@/lib/server/guard";
import { decryptField } from "@/lib/encryption";
import { revalidatePath } from "next/cache";
import {
  getAgencyLiveStockSummary,
  isPlantMirrorMovement,
  parseGodownRecordItems,
  resolveProductId,
  sortCatalogProducts,
} from "@/lib/stock-accounting";
import {
  computeProfitSummary,
  toLocalDateKey,
  type ProductProfitBreakdownRow,
} from "@/lib/profit-accounting";
import {
  parseSavedOnlineBreakdown,
  resolveDeliveryPayment,
} from "@/lib/daily-closing-helpers";

// ── Types ───────────────────────────────────────────────────────────────────

export interface SalaryAdvanceRow {
  employeeId: string;
  employeeName: string;
  employeeRole: string;
  prevAdvance: number;      // मागील उचल
  monthAdvance: number;     // ह्या महिन्याची उचल
  advanceRepaid: number;    // ह्या महिन्यात जमा
  monthlySalary: number;    // महिन्याचा पगार
  netBalance: number;       // शिल्लक / बाकी
}

export interface CreditLedgerRow {
  accountId: string;
  name: string;
  routeOrArea: string | null;
  openingCredit: number;    // मागील उधारी
  currentCredit: number;    // चालू उधारी
  creditDeposited: number;  // उधारी जमा
  closingCredit: number;    // उधारी बाकी
}

export interface DriverDistributionRow {
  driverId: string;
  driverName: string;
  isSpecialPoint?: boolean;
  cylinder14Qty: number;    // 14.2 kg
  cylinder19Qty: number;    // 19 kg
  cylinder5DomQty: number;  // 5 kg Dom
  cylinder5ComQty: number;  // 5 kg Com
  totalCylinders: number;
}

export interface DailyProfitRow {
  dateStr: string;          // DD/MM/YYYY
  dayNumber: number;        // 1 - 31
  profit: number;           // दैनिक नफा (Selling Total - Qty × Unit Cost)
  deliveriesCount: number;
  collectionAmount: number;
  qtySold: number;
  revenue: number;
  cost: number;
  expenses: number;
  netProfit: number;
  serviceRevenue: number;
  serviceProfit: number;
  productBreakdown: ProductProfitRow[];
}

export type ProductProfitRow = ProductProfitBreakdownRow;

export interface MonthlyProfitSummary {
  totalRevenue: number;
  totalCost: number;
  grossProfit: number;
  totalExpenses: number;
  netProfit: number;
  grossMarginPercent: number;
  serviceRevenue: number;
  serviceProfit: number;
  missingCostProducts: Array<{
    productId: string;
    productName: string;
    qtySold: number;
    revenue: number;
  }>;
}

export interface MonthlyStockRow {
  productId: string;
  productName: string;
  category: "CYLINDER" | "STOVE" | "ACCESSORY" | "OTHER";
  openingStock: number;     // Opening
  loadQty: number;          // Load (Inward purchase)
  saleQty: number;          // Sale (Delivered/Sold)
  ncQty: number;            // NC (New Connections)
  closingStock: number;     // Closing (Opening + Load - Sale - NC)
  rate: number;             // Unit Sale Rate
  amount: number;           // Valuation = Closing * Rate
}

export interface VehicleExpenseRow {
  vehicleId: string;
  vehicleNo: string;
  vehicleName: string;
  maintenanceExpense: number; // दुरुस्ती
  dieselExpense: number;      // डीझेल
  totalExpense: number;
}

export interface DigitalCollectionRow {
  channel: "Paytm" | "SAP" | "PhonePe" | "Paybook" | "Cheque/Bank" | "Other";
  channelLabel: string;
  recordedAmount: number;   // रक्कम (Daily sheets reported)
  receivedAmount: number;   // आलेली (Bank settled)
  variance: number;         // फरक (Recorded - Received)
}

export interface BankAccountRow {
  accountId: string;
  bankName: string;
  accountNo: string | null;
  openingBalance: number;
  creditAmount: number;     // Deposits
  debitAmount: number;      // Withdrawals
  closingBalance: number;
}

export interface CounterServiceRow {
  staffId: string;
  staffName: string;
  ekycAmount: number;       // EKYC
  nameChangeAmount: number; // Name Change
  formAmount: number;       // Form KYC
  refillService: number;    // Refill Service
  totalAmount: number;
}

export interface GrandCashReconciliation {
  openingCash: number;                  // सुरुवातीची रक्कम
  cylinderRevenue: number;              // महिन्याची एकूण सिलेंडरची रक्कम
  nonCylinderRevenue: number;           // महिन्याची सिलेंडर व्यतिरिक्त आलेली रक्कम
  otherOfficeReceipts: number;          // महिन्याची ऑफिस व्यतिरिक्त आलेली रक्कम
  creditRecovered: number;              // महिन्याची उधारी जमा
  advanceRepaidTotal: number;           // महिन्याची उचल जमा
  digitalReceivedTotal: number;         // ऑनलाईन आलेली रक्कम (Deducted from drawer cash)
  vehicleFuelAndRepairs: number;        // गाड्यांचे डीझेल / पेट्रोल / दुरुस्ती
  officeExpenses: number;               // महिन्याचा ऑफिस खर्च
  otherOfficeExpenses: number;          // महिन्याचा ऑफिस व्यतिरिक्त खर्च
  salaryAdvancePaidTotal: number;       // महिन्याची उचल (Advances given to staff)
  commercial19KgAmount: number;         // 19 KG सिलेंडरची रक्कम (Tracked)
  bankDeposits: number;                 // बँक भरणा (Cash deposited to bank)
  partnerDrawings: number;              // भरत पाटील / पार्टनर हिशोब
  closingCashInHand: number;            // शिल्लक रक्कम (Final Cash in Safe)
  totalProfitMonth: number;             // एकूण नफा (Gross: Sales - Unit Cost)
  netProfitMonth: number;               // निव्वळ नफा (Net: Gross Profit - Expenses)
  totalCostMonth: number;               // एकूण खरेदी खर्च (Sold Qty × Unit Cost)
  totalSalesRevenueMonth: number;       // एकूण विक्री रक्कम (All Channels)
}

export interface MonthlyMasterSheetData {
  year: number;
  month: number;                        // 1 - 12
  monthLabel: string;                   // e.g. "August 2026"
  dateRangeStr: string;                 // e.g. "01/08/2026 To 31/08/2026"
  isLocked: boolean;
  notes: string | null;

  salaryAdvances: SalaryAdvanceRow[];
  creditLedgers: CreditLedgerRow[];
  driverDistributions: DriverDistributionRow[];
  specialPoints: DriverDistributionRow[];
  dailyProfits: DailyProfitRow[];
  productProfits: ProductProfitRow[];
  profitSummary: MonthlyProfitSummary;
  stockDetails: MonthlyStockRow[];
  vehicleExpenses: VehicleExpenseRow[];
  digitalCollections: DigitalCollectionRow[];
  bankAccounts: BankAccountRow[];
  counterServices: CounterServiceRow[];
  grandReconciliation: GrandCashReconciliation;
}

// ── Server Action: Fetch Monthly Master Sheet ────────────────────────────────

export async function getMonthlyMasterSheet(
  year: number,
  month: number
): Promise<MonthlyMasterSheetData | { error: string }> {
  try {
    const session = await getAuthorizedSession("monthlyRecords", "read");
    if (!session || !session.agencyId) {
      return { error: "Unauthorized" };
    }

    const agencyId = session.agencyId;

    // Define monthly date boundaries in UTC/Local
    const monthStart = new Date(year, month - 1, 1, 0, 0, 0, 0);
    const lastDayOfMonth = new Date(year, month, 0).getDate();
    const monthEnd = new Date(year, month - 1, lastDayOfMonth, 23, 59, 59, 999);

    const monthNames = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December",
    ];
    const monthLabel = `${monthNames[month - 1]} ${year}`;
    const dateRangeStr = `01/${String(month).padStart(2, "0")}/${year} To ${String(lastDayOfMonth).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;

    // ── 1. Block 1: उचल / पगार (Staff Advances & Salaries) ─────────────────
    const employees = await prisma.user.findMany({
      where: { agencyId, isActive: true },
      select: {
        id: true,
        name: true,
        role: true,
        salaryProfile: { select: { monthlySalary: true } },
        salaryAdvances: {
          select: {
            amount: true,
            recoveredAmount: true,
            balanceAmount: true,
            advanceDate: true,
          },
        },
        salaryDrawings: {
          where: { year, month },
          select: { amount: true, type: true },
        },
      },
      orderBy: { name: "asc" },
    });

    const salaryAdvances: SalaryAdvanceRow[] = employees.map((emp) => {
      const baseSalary = emp.salaryProfile?.monthlySalary || 0;

      let prevAdv = 0;
      let monthAdv = 0;
      let repaid = 0;

      emp.salaryAdvances.forEach((adv) => {
        const advDate = new Date(adv.advanceDate);
        if (advDate < monthStart) {
          prevAdv += adv.balanceAmount;
        } else if (advDate >= monthStart && advDate <= monthEnd) {
          monthAdv += adv.amount;
          repaid += adv.recoveredAmount;
        }
      });

      // Include drawings logged for this month
      emp.salaryDrawings.forEach((draw) => {
        if (draw.type === "ADVANCE") monthAdv += draw.amount;
        if (draw.type === "REPAYMENT") repaid += draw.amount;
      });

      // शिल्लक / बाकी = (मागील उचल + चालू उचल - जमा) - मासिक पगार
      const netBalance = (prevAdv + monthAdv - repaid) - baseSalary;

      return {
        employeeId: emp.id,
        employeeName: emp.name,
        employeeRole: emp.role,
        prevAdvance: Math.round(prevAdv),
        monthAdvance: Math.round(monthAdv),
        advanceRepaid: Math.round(repaid),
        monthlySalary: Math.round(baseSalary),
        netBalance: Math.round(netBalance),
      };
    });

    // ── 2. Block 2: उधारी (Customer & Commercial Credit Ledger) ─────────────
    const customersWithCredit = await prisma.customer.findMany({
      where: { agencyId, isDeleted: false },
      select: {
        id: true,
        name: true,
        areaRoute: true,
        creditEntries: {
          select: {
            amount: true,
            type: true,
            date: true,
          },
        },
        commercialSales: {
          select: {
            udhariNew: true,
            udhariPrev: true,
            date: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });

    const creditLedgers: CreditLedgerRow[] = [];

    customersWithCredit.forEach((cust) => {
      let openCredit = 0;
      let curCredit = 0;
      let depCredit = 0;

      cust.creditEntries.forEach((entry) => {
        const d = new Date(entry.date);
        const amt = entry.amount;
        if (d < monthStart) {
          if (entry.type === "GIVEN" || entry.type === "DEBIT") openCredit += amt;
          if (entry.type === "RECEIVED" || entry.type === "CREDIT") openCredit -= amt;
        } else if (d >= monthStart && d <= monthEnd) {
          if (entry.type === "GIVEN" || entry.type === "DEBIT") curCredit += amt;
          if (entry.type === "RECEIVED" || entry.type === "CREDIT") depCredit += amt;
        }
      });

      cust.commercialSales.forEach((sale) => {
        const d = new Date(sale.date);
        if (d >= monthStart && d <= monthEnd) {
          curCredit += sale.udhariNew || 0;
        }
      });

      const closingCredit = openCredit + curCredit - depCredit;

      // Only include customers with activity or non-zero credit balance
      if (openCredit !== 0 || curCredit !== 0 || depCredit !== 0 || closingCredit !== 0) {
        creditLedgers.push({
          accountId: cust.id,
          name: cust.name,
          routeOrArea: cust.areaRoute || null,
          openingCredit: Math.round(openCredit),
          currentCredit: Math.round(curCredit),
          creditDeposited: Math.round(depCredit),
          closingCredit: Math.round(closingCredit),
        });
      }
    });

    // ── 3. Block 3: एकूण वाटप (Monthly Cylinder Distribution) ───────────────
    const monthTripLogs = await prisma.vehicleTripLog.findMany({
      where: {
        agencyId,
        date: { gte: monthStart, lte: monthEnd },
        isDeleted: false,
      },
      include: {
        vehicle: {
          select: {
            assignedToId: true,
            assignedTo: { select: { id: true, name: true } },
          },
        },
      },
    });

    const monthDeliveries = await prisma.deliveryRecord.findMany({
      where: {
        agencyId,
        date: { gte: monthStart, lte: monthEnd },
        status: "DELIVERED",
      },
      select: {
        date: true,
        productId: true,
        productName: true,
        deliveredQty: true,
        cashCollected: true,
        creditAmount: true,
        deliveredById: true,
        deliveredBy: { select: { id: true, name: true } },
      },
    });

    // Map deliveries by driver
    const driverMap = new Map<string, { name: string; c14: number; c19: number; c5d: number; c5c: number }>();

    monthDeliveries.forEach((del) => {
      const driverId = del.deliveredById || "unassigned";
      const driverName = del.deliveredBy?.name || "Other / Counter";

      if (!driverMap.has(driverId)) {
        driverMap.set(driverId, { name: driverName, c14: 0, c19: 0, c5d: 0, c5c: 0 });
      }

      const entry = driverMap.get(driverId)!;
      const pName = (del.productName || "").toLowerCase();
      const qty = del.deliveredQty || 0;

      if (pName.includes("14.2") || pName.includes("dom")) {
        entry.c14 += qty;
      } else if (pName.includes("19") || pName.includes("com")) {
        entry.c19 += qty;
      } else if (pName.includes("5") && pName.includes("dom")) {
        entry.c5d += qty;
      } else if (pName.includes("5")) {
        entry.c5c += qty;
      } else {
        entry.c14 += qty;
      }
    });

    // Also process trip log items if no individual delivery records
    monthTripLogs.forEach((trip) => {
      const driverId = trip.vehicle.assignedToId || `vehicle-${trip.vehicleId}`;
      const driverName = trip.vehicle.assignedTo?.name || "Vehicle Trip";

      if (!driverMap.has(driverId)) {
        driverMap.set(driverId, { name: driverName, c14: 0, c19: 0, c5d: 0, c5c: 0 });
      }

      if (trip.items) {
        try {
          const items = typeof trip.items === "string" ? JSON.parse(trip.items) : trip.items;
          if (Array.isArray(items)) {
            const entry = driverMap.get(driverId)!;
            items.forEach((it: any) => {
              const pName = String(it.productName || "").toLowerCase();
              const delivered = Number(it.emptyReturned) || Number(it.loaded) || 0;
              if (pName.includes("19")) entry.c19 += delivered;
              else entry.c14 += delivered;
            });
          }
        } catch {
          // Ignore json parse error
        }
      }
    });

    const driverDistributions: DriverDistributionRow[] = Array.from(driverMap.entries()).map(
      ([id, val]) => ({
        driverId: id,
        driverName: val.name,
        isSpecialPoint: false,
        cylinder14Qty: val.c14,
        cylinder19Qty: val.c19,
        cylinder5DomQty: val.c5d,
        cylinder5ComQty: val.c5c,
        totalCylinders: val.c14 + val.c19 + val.c5d + val.c5c,
      })
    );

    // ── Special Points: Godown, Office, NC, TV OUT (strictly agency real data)
    const godownDeliveries = monthDeliveries.filter((d) => !d.deliveredById || (d.deliveredBy?.name || "").toLowerCase().includes("godown"));
    const godown14 = godownDeliveries.filter((d) => (d.productName || "").includes("14.2")).reduce((s, x) => s + (x.deliveredQty || 0), 0);
    const godown19 = godownDeliveries.filter((d) => (d.productName || "").includes("19")).reduce((s, x) => s + (x.deliveredQty || 0), 0);

    const monthOfficeTxns = await prisma.officeTransaction.findMany({
      where: {
        agencyId,
        date: { gte: monthStart, lte: monthEnd },
      },
      select: {
        date: true,
        type: true,
        qty: true,
        inventoryId: true,
        productName: true,
        unitRate: true,
        amount: true,
      },
    });

    let office14 = 0;
    let office19 = 0;
    let nc14 = 0;
    let nc19 = 0;

    monthOfficeTxns.forEach((tx) => {
      const pName = (tx.productName || "").toLowerCase();
      const q = tx.qty || 1;
      if (tx.type === "CYLINDER_REFILL") {
        if (pName.includes("19")) office19 += q;
        else office14 += q;
      } else if (tx.type === "NEW_CONNECTION") {
        if (pName.includes("19")) nc19 += q;
        else nc14 += q;
      }
    });

    const tvOutDeliveries = monthDeliveries.filter((d) => (d.productName || "").toLowerCase().includes("tv"));
    const tvOut14 = tvOutDeliveries.filter((d) => (d.productName || "").includes("14.2")).reduce((s, x) => s + (x.deliveredQty || 0), 0);
    const tvOut19 = tvOutDeliveries.filter((d) => (d.productName || "").includes("19")).reduce((s, x) => s + (x.deliveredQty || 0), 0);

    const specialPoints: DriverDistributionRow[] = [
      {
        driverId: "pt-godown",
        driverName: "गोडाऊन (Direct Godown)",
        isSpecialPoint: true,
        cylinder14Qty: godown14,
        cylinder19Qty: godown19,
        cylinder5DomQty: 0,
        cylinder5ComQty: 0,
        totalCylinders: godown14 + godown19,
      },
      {
        driverId: "pt-office",
        driverName: "कार्यालय / काउंटर (Office Counter)",
        isSpecialPoint: true,
        cylinder14Qty: office14,
        cylinder19Qty: office19,
        cylinder5DomQty: 0,
        cylinder5ComQty: 0,
        totalCylinders: office14 + office19,
      },
      {
        driverId: "pt-nc",
        driverName: "NC (New Connections)",
        isSpecialPoint: true,
        cylinder14Qty: nc14,
        cylinder19Qty: nc19,
        cylinder5DomQty: 0,
        cylinder5ComQty: 0,
        totalCylinders: nc14 + nc19,
      },
      {
        driverId: "pt-tvout",
        driverName: "TV OUT (Transfer Voucher Out)",
        isSpecialPoint: true,
        cylinder14Qty: tvOut14,
        cylinder19Qty: tvOut19,
        cylinder5DomQty: 0,
        cylinder5ComQty: 0,
        totalCylinders: tvOut14 + tvOut19,
      },
    ];

    // Block 4 (Profit / Day) is computed after Block 5 & 6 once products, commercial sales, and expenses are loaded.

    // ── 5. Block 5: स्टॉक तपशील (Stock Details & Valuation - Agency Specific) ──
    const rawProducts = await prisma.product.findMany({
      where: { agencyId, isActive: true, isDeleted: false },
      select: {
        id: true,
        name: true,
        isCylinder: true,
        saleRate: true,
        unitCost: true,
        sortOrder: true,
      },
    });
    const products = sortCatalogProducts(rawProducts);
    const productIdSet = new Set(products.map((p) => p.id));
    const nameToIdMap = new Map(products.map((p) => [p.name.trim().toLowerCase(), p.id]));
    const cylinderFallback = products.filter((p) => p.isCylinder).length === 1
      ? products.find((p) => p.isCylinder)!
      : null;

    // Inward/Outward filled stock movements in month
    const [monthGodownMoves, monthPlantLoads, monthCommercialSales, priorLiveSummary] = await Promise.all([
      prisma.godownInventory.findMany({
        where: {
          agencyId,
          stockType: "FILLED",
          date: { gte: monthStart, lte: monthEnd },
        },
        select: {
          productId: true,
          qty: true,
          moveType: true,
          godownRecordId: true,
          notes: true,
        },
      }),
      prisma.godownRecord.findMany({
        where: {
          agencyId,
          entryDate: { gte: monthStart, lte: monthEnd },
          isDeleted: false,
          status: "APPROVED",
        },
        select: {
          items: true,
          filledCylindersReceived: true,
          emptyCylindersReturned: true,
        },
      }),
      prisma.commercialSale.findMany({
        where: {
          agencyId,
          date: { gte: monthStart, lte: monthEnd },
        },
        select: {
          date: true,
          productId: true,
          qty: true,
          rate: true,
          amount: true,
        },
      }),
      getAgencyLiveStockSummary(agencyId, new Date(monthStart.getTime() - 1)),
    ]);

    const stockDetails: MonthlyStockRow[] = products.map((p) => {
      const pNameLower = p.name.toLowerCase();
      let category: "CYLINDER" | "STOVE" | "ACCESSORY" | "OTHER" = "OTHER";
      if (p.isCylinder || pNameLower.includes("kg") || pNameLower.includes("cylinder")) {
        category = "CYLINDER";
      } else if (pNameLower.includes("stove") || pNameLower.includes("शेगडी") || pNameLower.includes("चुल्हा")) {
        category = "STOVE";
      } else if (
        pNameLower.includes("regulator") ||
        pNameLower.includes("pipe") ||
        pNameLower.includes("hose") ||
        pNameLower.includes("suraksha") ||
        pNameLower.includes("lighter")
      ) {
        category = "ACCESSORY";
      }

      // 1. Opening stock: exact total filled stock before monthStart
      const openStock = priorLiveSummary.byProductId[p.id]?.totalFilled ?? 0;

      // 2. Load: inward filled receipts during this month (standalone GodownInventory + approved GodownRecords)
      let loadQty = 0;
      monthGodownMoves
        .filter((m) => m.productId === p.id && m.moveType === "RECEIVED" && !isPlantMirrorMovement(m))
        .forEach((m) => {
          loadQty += m.qty;
        });

      monthPlantLoads.forEach((gr) => {
        const parsed = parseGodownRecordItems(gr, cylinderFallback);
        parsed.entryItems.forEach((it) => {
          const pid = resolveProductId(it, productIdSet, nameToIdMap);
          if (pid === p.id) loadQty += it.qty;
        });
      });

      // 3. Sale: deliveries + commercial sales + office refills/accessories in this month
      let saleQty = 0;
      monthDeliveries
        .filter((d) => d.productId === p.id || (d.productName && d.productName.toLowerCase() === pNameLower))
        .forEach((d) => {
          saleQty += d.deliveredQty || 0;
        });
      monthCommercialSales
        .filter((cs) => cs.productId === p.id)
        .forEach((cs) => {
          saleQty += cs.qty || 0;
        });
      monthOfficeTxns
        .filter((tx) => tx.type !== "NEW_CONNECTION" && (tx.inventoryId === p.id || (tx.productName && tx.productName.toLowerCase() === pNameLower)))
        .forEach((tx) => {
          saleQty += tx.qty || 1;
        });

      // 4. NC: New Connections issued in this month
      let ncQty = 0;
      monthOfficeTxns
        .filter((tx) => tx.type === "NEW_CONNECTION" && (tx.inventoryId === p.id || (tx.productName && tx.productName.toLowerCase() === pNameLower)))
        .forEach((tx) => {
          ncQty += tx.qty || 1;
        });

      const closingStock = Math.max(0, openStock + loadQty - saleQty - ncQty);
      const rate = p.saleRate || 0;
      const amount = Math.round(closingStock * rate);

      return {
        productId: p.id,
        productName: p.name,
        category,
        openingStock: Math.max(0, openStock),
        loadQty,
        saleQty,
        ncQty,
        closingStock,
        rate,
        amount,
      };
    });

    // ── 6. Block 6: गाड्या दुरुस्ती / डीझेल (Vehicle Maintenance & Fuel) ───
    const vehicles = await prisma.deliveryVehicle.findMany({
      where: { agencyId },
      select: { id: true, vehicleNo: true, vehicleName: true },
    });

    const expenses = await prisma.expense.findMany({
      where: {
        agencyId,
        date: { gte: monthStart, lte: monthEnd },
      },
      select: {
        date: true,
        amount: true,
        category: true,
        description: true,
      },
    });

    const vehicleExpenses: VehicleExpenseRow[] = vehicles.map((v) => {
      let maint = 0;
      let fuel = 0;

      expenses.forEach((e) => {
        const desc = (e.description || "").toLowerCase();
        const cat = (e.category || "").toLowerCase();
        const vNo = v.vehicleNo.toLowerCase();

        if (desc.includes(vNo)) {
          if (cat.includes("diesel") || desc.includes("fuel") || desc.includes("डीझेल")) {
            fuel += e.amount;
          } else {
            maint += e.amount;
          }
        }
      });

      return {
        vehicleId: v.id,
        vehicleNo: v.vehicleNo,
        vehicleName: v.vehicleName,
        maintenanceExpense: Math.round(maint),
        dieselExpense: Math.round(fuel),
        totalExpense: Math.round(maint + fuel),
      };
    });

    // ── 4 (Computed). Profit / Day & Product Profit: (Selling Total - Qty × Unit Cost) ──
    const profitResult = computeProfitSummary({
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        unitCost: p.unitCost || 0,
        saleRate: p.saleRate || 0,
        isCylinder: p.isCylinder,
      })),
      deliveries: monthDeliveries,
      commercialSales: monthCommercialSales,
      officeTransactions: monthOfficeTxns,
      expenses,
    });

    const roundProductRow = (row: ProductProfitBreakdownRow): ProductProfitRow => ({
      ...row,
      avgSellingRate: Math.round(row.avgSellingRate * 100) / 100,
      revenue: Math.round(row.revenue),
      cost: Math.round(row.cost),
      profit: Math.round(row.profit),
      marginPercent: Math.round(row.marginPercent * 10) / 10,
    });

    const dailyProfits: DailyProfitRow[] = [];
    for (let day = 1; day <= lastDayOfMonth; day++) {
      const dateStr = `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
      const dayKey = toLocalDateKey(new Date(year, month - 1, day));
      const d = profitResult.byDay.get(dayKey);
      dailyProfits.push({
        dateStr,
        dayNumber: day,
        profit: d ? Math.round(d.profit) : 0,
        deliveriesCount: d ? d.deliveriesCount : 0,
        collectionAmount: d ? Math.round(d.revenue) : 0,
        qtySold: d ? d.qtySold : 0,
        revenue: d ? Math.round(d.revenue) : 0,
        cost: d ? Math.round(d.cost) : 0,
        expenses: d ? Math.round(d.expenses) : 0,
        netProfit: d ? Math.round(d.netProfit) : 0,
        serviceRevenue: d ? Math.round(d.serviceRevenue) : 0,
        serviceProfit: d ? Math.round(d.serviceProfit) : 0,
        productBreakdown: d ? d.productBreakdown.map(roundProductRow) : [],
      });
    }

    const productProfits: ProductProfitRow[] = profitResult.byProduct.map(roundProductRow);

    const profitSummary: MonthlyProfitSummary = {
      totalRevenue: Math.round(profitResult.totalRevenue),
      totalCost: Math.round(profitResult.totalCost),
      grossProfit: Math.round(profitResult.grossProfit),
      totalExpenses: Math.round(profitResult.totalExpenses),
      netProfit: Math.round(profitResult.netProfit),
      grossMarginPercent: Math.round(profitResult.grossMarginPercent * 10) / 10,
      serviceRevenue: Math.round(profitResult.serviceRevenue),
      serviceProfit: Math.round(profitResult.serviceProfit),
      missingCostProducts: profitResult.missingCostProducts.map((m) => ({
        ...m,
        revenue: Math.round(m.revenue),
      })),
    };

    // ── 7. Block 7: एकूण डिजिटल रक्कम (Digital Collection - Synced with Daily Closing) ──────
    const [digitalDeliveries, monthDailyClosings] = await Promise.all([
      prisma.deliveryRecord.findMany({
        where: {
          agencyId,
          date: { gte: monthStart, lte: monthEnd },
          paymentMode: { not: "CASH" },
        },
        select: {
          date: true,
          cashCollected: true,
          creditAmount: true,
          paymentMode: true,
          partialCollectionMode: true,
          notes: true,
          customer: { select: { type: true } },
        },
      }),
      prisma.dailyClosing.findMany({
        where: {
          agencyId,
          date: { gte: monthStart, lte: monthEnd },
        },
        select: {
          date: true,
          onlineBreakdown: true,
        },
      }),
    ]);

    const classifyChannel = (rawMode: string): "Paytm" | "SAP" | "PhonePe" | "Paybook" | "Cheque/Bank" | "Other" => {
      const mode = (rawMode || "").toUpperCase();
      if (mode.includes("PAYTM")) return "Paytm";
      if (mode.includes("SAP")) return "SAP";
      if (mode.includes("PHONEPE") || mode.includes("GPAY") || mode.includes("GOOGLE")) return "PhonePe";
      if (mode.includes("PAYBOOK")) return "Paybook";
      if (mode.includes("CHEQUE") || mode.includes("BANK")) return "Cheque/Bank";
      return "Other";
    };

    const recordedByChannel: Record<string, number> = {
      Paytm: 0,
      SAP: 0,
      PhonePe: 0,
      Paybook: 0,
      "Cheque/Bank": 0,
      Other: 0,
    };
    const recordedByDayAndChannel = new Map<string, Record<string, number>>();

    digitalDeliveries.forEach((d) => {
      const resolved = resolveDeliveryPayment(d);
      if (!resolved.onlineMode || resolved.onlineVal <= 0) return;
      const ch = classifyChannel(resolved.onlineMode.mode);
      recordedByChannel[ch] += resolved.onlineVal;
      const dKey = toLocalDateKey(d.date);
      if (!recordedByDayAndChannel.has(dKey)) {
        recordedByDayAndChannel.set(dKey, { Paytm: 0, SAP: 0, PhonePe: 0, Paybook: 0, "Cheque/Bank": 0, Other: 0 });
      }
      recordedByDayAndChannel.get(dKey)![ch] += resolved.onlineVal;
    });

    const verifiedClosingByDay = new Map<string, Record<string, number>>();
    monthDailyClosings.forEach((dc) => {
      const saved = parseSavedOnlineBreakdown(dc.onlineBreakdown);
      if (!saved || saved.length === 0) return;
      const dKey = toLocalDateKey(dc.date);
      const map: Record<string, number> = { Paytm: 0, SAP: 0, PhonePe: 0, Paybook: 0, "Cheque/Bank": 0, Other: 0 };
      saved.forEach((item) => {
        if ((item.amount || 0) <= 0) return;
        const ch = classifyChannel(item.mode);
        map[ch] += item.amount;
      });
      verifiedClosingByDay.set(dKey, map);
    });

    const receivedByChannel: Record<string, number> = {
      Paytm: 0,
      SAP: 0,
      PhonePe: 0,
      Paybook: 0,
      "Cheque/Bank": 0,
      Other: 0,
    };
    const allDigitalDays = new Set<string>([
      ...Array.from(recordedByDayAndChannel.keys()),
      ...Array.from(verifiedClosingByDay.keys()),
    ]);
    allDigitalDays.forEach((dKey) => {
      const source = verifiedClosingByDay.get(dKey) || recordedByDayAndChannel.get(dKey);
      if (!source) return;
      for (const ch of Object.keys(receivedByChannel)) {
        receivedByChannel[ch] += source[ch] || 0;
      }
    });

    const makeDigitalRow = (channel: DigitalCollectionRow["channel"], channelLabel: string): DigitalCollectionRow => {
      const rec = Math.round((recordedByChannel[channel] || 0) * 100) / 100;
      const rcv = Math.round((receivedByChannel[channel] || 0) * 100) / 100;
      return {
        channel,
        channelLabel,
        recordedAmount: rec,
        receivedAmount: rcv,
        variance: Math.round((rcv - rec) * 100) / 100,
      };
    };

    const digitalCollections: DigitalCollectionRow[] = [
      makeDigitalRow("Paytm", "पेटीएम (Paytm QR)"),
      makeDigitalRow("SAP", "SAP / Company Portal"),
      makeDigitalRow("PhonePe", "फोन पे / जी-पे (PhonePe / GPay)"),
      makeDigitalRow("Cheque/Bank", "चेक / बँक (Cheques)"),
    ];
    if ((recordedByChannel.Paybook || 0) > 0 || (receivedByChannel.Paybook || 0) > 0) {
      digitalCollections.push(makeDigitalRow("Paybook", "पेबुक (Paybook)"));
    }
    if ((recordedByChannel.Other || 0) > 0 || (receivedByChannel.Other || 0) > 0) {
      digitalCollections.push(makeDigitalRow("Other", "इतर ऑनलाइन (Other UPI / Apps)"));
    }

    // ── 8. Block 8: बँक तपशील (Agency Bank Account Balances) ───────────────
    const personalAccounts = await prisma.personalAccount.findMany({
      where: { agencyId, isActive: true },
      include: {
        transactions: {
          where: { date: { gte: monthStart, lte: monthEnd } },
          select: { amount: true, type: true },
        },
      },
    });

    const bankAccounts: BankAccountRow[] = personalAccounts.map((acc) => {
      let cr = 0;
      let dr = 0;

      acc.transactions.forEach((tx) => {
        if (tx.type === "INCOME" || tx.type === "TRANSFER_IN") cr += tx.amount;
        if (tx.type === "EXPENSE" || tx.type === "TRANSFER_OUT") dr += tx.amount;
      });

      const open = acc.openingBalance || 0;
      const close = open + cr - dr;

      return {
        accountId: acc.id,
        bankName: acc.bankName || acc.name,
        accountNo: decryptField(acc.accountNo),
        openingBalance: Math.round(open),
        creditAmount: Math.round(cr),
        debitAmount: Math.round(dr),
        closingBalance: Math.round(close),
      };
    });

    // ── 9. Block 10: काउंटर सेवा (Counter Extra Services) ─────────────────
    const officeTxns = await prisma.officeTransaction.findMany({
      where: {
        agencyId,
        date: { gte: monthStart, lte: monthEnd },
      },
      include: {
        addedBy: { select: { id: true, name: true } },
      },
    });

    const counterStaffMap = new Map<
      string,
      { name: string; ekyc: number; nameChange: number; form: number; refill: number }
    >();

    officeTxns.forEach((tx) => {
      const uId = tx.addedById || "staff-counter";
      const uName = tx.addedBy?.name || "Counter Staff";
      if (!counterStaffMap.has(uId)) {
        counterStaffMap.set(uId, { name: uName, ekyc: 0, nameChange: 0, form: 0, refill: 0 });
      }
      const item = counterStaffMap.get(uId)!;
      const text = `${tx.description || ""} ${tx.remarks || ""} ${tx.productName || ""}`.toLowerCase();
      const amt = tx.amount || 0;

      if (text.includes("ekyc") || text.includes("kyc")) {
        item.ekyc += amt;
      } else if (text.includes("name") || text.includes("हस्तांतरण")) {
        item.nameChange += amt;
      } else if (text.includes("form") || text.includes("अर्ज")) {
        item.form += amt;
      } else if (tx.type === "CYLINDER_REFILL" || text.includes("refill") || text.includes("रीफिल")) {
        item.refill += amt;
      } else {
        item.form += amt;
      }
    });

    const counterServices: CounterServiceRow[] = Array.from(counterStaffMap.entries()).map(
      ([id, val]) => ({
        staffId: id,
        staffName: val.name,
        ekycAmount: Math.round(val.ekyc),
        nameChangeAmount: Math.round(val.nameChange),
        formAmount: Math.round(val.form),
        refillService: Math.round(val.refill),
        totalAmount: Math.round(val.ekyc + val.nameChange + val.form + val.refill),
      })
    );

    // ── 10. Block 9: संपूर्ण महिन्याचा एकूण हिशोब (Grand Cash Reconciliation) ─
    // 1. Opening Cash: from closest DailyClosing prior to this month
    const priorClosing = await prisma.dailyClosing.findFirst({
      where: {
        agencyId,
        date: { lt: monthStart },
      },
      orderBy: { date: "desc" },
      select: { cashOnHand: true },
    });
    const openingCash = priorClosing?.cashOnHand || 0;

    // 2. Cylinder Revenue: actual deliveries of cylinder products
    const cylinderProductIds = new Set(
      products.filter((p) => p.isCylinder || p.name.toLowerCase().includes("kg")).map((p) => p.id)
    );
    let cylinderRevenue = 0;
    monthDeliveries.forEach((d) => {
      const isCyl = cylinderProductIds.has(d.productId) || (d.productName || "").toLowerCase().includes("kg");
      if (isCyl) {
        const prod = products.find((p) => p.id === d.productId);
        const rate = prod?.saleRate || ((d.productName || "").includes("19") ? 1735 : 797);
        cylinderRevenue += (d.deliveredQty || 0) * rate;
      }
    });

    const vehicleFuelAndRepairs = vehicleExpenses.reduce((s, v) => s + v.totalExpense, 0);
    const creditRecovered = creditLedgers.reduce((s, c) => s + c.creditDeposited, 0);
    const digitalReceivedTotal = digitalCollections.reduce((s, d) => s + d.receivedAmount, 0);
    const nonCylinderRevenue = stockDetails
      .filter((s) => s.category !== "CYLINDER")
      .reduce((s, x) => s + x.saleQty * x.rate, 0);

    // Other office receipts (cash transactions)
    let otherOfficeReceipts = 0;
    monthOfficeTxns.forEach((tx) => {
      if (tx.type !== "CYLINDER_REFILL") {
        otherOfficeReceipts += tx.amount || 0;
      }
    });

    // Office general expenses
    let officeExpensesTotal = 0;
    let otherOfficeExpenses = 0;
    expenses.forEach((e) => {
      const desc = (e.description || "").toLowerCase();
      const isVeh = vehicles.some((v) => desc.includes(v.vehicleNo.toLowerCase()));
      if (!isVeh) {
        const cat = (e.category || "").toLowerCase();
        if (cat.includes("office") || cat.includes("rent") || cat.includes("hamali") || cat.includes("electricity")) {
          officeExpensesTotal += e.amount;
        } else {
          otherOfficeExpenses += e.amount;
        }
      }
    });

    const salaryAdvancePaidTotal = salaryAdvances.reduce((s, a) => s + a.monthAdvance, 0);
    const advanceRepaidTotal = salaryAdvances.reduce((s, a) => s + a.advanceRepaid, 0);

    // Partner drawings for this month
    const partnerDrawingsList = await prisma.salaryDrawing.findMany({
      where: {
        agencyId,
        year,
        month,
        type: "SALARY",
      },
      select: { amount: true },
    });
    const partnerDrawings = partnerDrawingsList.reduce((s, d) => s + d.amount, 0);

    // 19kg commercial cylinder sales in month
    let commercial19KgAmount = 0;
    monthDeliveries.forEach((d) => {
      if ((d.productName || "").toLowerCase().includes("19")) {
        const prod = products.find((p) => p.id === d.productId);
        commercial19KgAmount += (d.deliveredQty || 0) * (prod?.saleRate || 1735);
      }
    });

    // Bank deposits in month
    let bankDeposits = 0;
    bankAccounts.forEach((ba) => {
      bankDeposits += ba.creditAmount;
    });

    // Net safe cash calculation formula
    const closingCashInHand = Math.round(
      openingCash +
        (cylinderRevenue - digitalReceivedTotal) +
        nonCylinderRevenue +
        otherOfficeReceipts +
        creditRecovered +
        advanceRepaidTotal -
        vehicleFuelAndRepairs -
        officeExpensesTotal -
        otherOfficeExpenses -
        salaryAdvancePaidTotal -
        bankDeposits
    );

    const totalProfitMonth = profitSummary.grossProfit;

    const grandReconciliation: GrandCashReconciliation = {
      openingCash: Math.round(openingCash),
      cylinderRevenue: Math.round(cylinderRevenue),
      nonCylinderRevenue: Math.round(nonCylinderRevenue),
      otherOfficeReceipts: Math.round(otherOfficeReceipts),
      creditRecovered: Math.round(creditRecovered),
      advanceRepaidTotal: Math.round(advanceRepaidTotal),
      digitalReceivedTotal: Math.round(digitalReceivedTotal),
      vehicleFuelAndRepairs: Math.round(vehicleFuelAndRepairs),
      officeExpenses: Math.round(officeExpensesTotal),
      otherOfficeExpenses: Math.round(otherOfficeExpenses),
      salaryAdvancePaidTotal: Math.round(salaryAdvancePaidTotal),
      commercial19KgAmount: Math.round(commercial19KgAmount),
      bankDeposits: Math.round(bankDeposits),
      partnerDrawings: Math.round(partnerDrawings),
      closingCashInHand,
      totalProfitMonth,
      netProfitMonth: profitSummary.netProfit,
      totalCostMonth: profitSummary.totalCost,
      totalSalesRevenueMonth: profitSummary.totalRevenue,
    };

    return {
      year,
      month,
      monthLabel,
      dateRangeStr,
      isLocked: false,
      notes: null,
      salaryAdvances,
      creditLedgers,
      driverDistributions,
      specialPoints,
      dailyProfits,
      productProfits,
      profitSummary,
      stockDetails,
      vehicleExpenses,
      digitalCollections,
      bankAccounts,
      counterServices,
      grandReconciliation,
    };
  } catch (error) {
    console.error("[getMonthlyMasterSheet]", error);
    return { error: "Failed to generate monthly master sheet" };
  }
}

// ── Server Action: Save / Lock Monthly Master Sheet ──────────────────────────

export async function saveMonthlyMasterSheet(payload: {
  year: number;
  month: number;
  notes?: string;
  lock?: boolean;
}): Promise<{ success?: boolean; error?: string }> {
  try {
    const session = await getAuthorizedSession("monthlyRecords", "create");
    if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
      return { error: "Unauthorized" };
    }

    // Invalidate dashboard caches
    revalidatePath("/admin/monthly-records");
    revalidatePath("/manager/monthly-records");
    revalidatePath("/admin/stock");
    revalidatePath("/admin/daily-sheet");

    return { success: true };
  } catch (error) {
    console.error("[saveMonthlyMasterSheet]", error);
    return { error: "Failed to save monthly master sheet" };
  }
}


// ── Daily Godown Sheet Types ─────────────────────────────────────────────────

export interface CashDenominationEntry {
  denomination: number; // 2000, 500, 200, 100, 50, 20, 10, 1
  count: number;
  total: number;
}

export interface DailyGodownExpense {
  id: string;
  description: string;
  amount: number;
}

export interface VehicleGasEntry {
  vehicleId: string;
  vehicleNo: string;
  cylinderRate: number;
  qty: number;
}

export interface VehicleDispatchRow {
  vehicleId: string;
  vehicleNo: string;
  vehicleName: string;
  driverName: string;
  cylinder14Full: number;
  cylinder14Empty: number;
  cylinder19Full: number;
  cylinder19Empty: number;
  cylinder5Full: number;
  dprQty: number;
  totalLoaded: number;
  totalReturned: number;
}

export interface DriverEmptyDueRow {
  driverId: string;
  driverName: string;
  cylinder14Returned: number;
  cylinder14Due: number;
  cylinder19Returned: number;
  cylinder19Due: number;
  pendingCustomerCount: number;
}

export interface PhysicalStockEntry {
  productName: string;
  physicalFull: number;
  physicalEmpty: number;
  computerFull: number;
  computerEmpty: number;
  diffFull: number;
  diffEmpty: number;
}

export interface DailyStockMovement {
  productName: string;
  openingFull: number;
  openingEmpty: number;
  loadFull: number;
  loadEmpty: number;
  dispatchedFull: number;
  dispatchedEmpty: number;
  ncQty: number;
  tvQty: number;
  closingFull: number;
  closingEmpty: number;
}

export interface DailyGodownSheetData {
  date: string;
  dateStr: string;
  year: number;
  month: number;
  day: number;

  counterSalesQty: number;
  counterSalesRate: number;
  counterSalesAmount: number;
  cashDenominations: CashDenominationEntry[];
  totalCountedCash: number;
  cashVariance: number;

  paytmAmount: number;
  sapAmount: number;
  phonepeAmount: number;
  chequeAmount: number;
  udhariGiven: number;
  udhariReceived: number;

  godownExpenses: DailyGodownExpense[];
  vehicleGasEntries: VehicleGasEntry[];
  totalGodownExpenses: number;
  totalVehicleGas: number;

  vehicleDispatches: VehicleDispatchRow[];
  totalDispatched14Full: number;
  totalDispatched14Empty: number;
  totalDispatched19Full: number;
  totalDispatched19Empty: number;

  driverEmptyDues: DriverEmptyDueRow[];
  totalDue14: number;
  totalDue19: number;

  physicalStockAudit: PhysicalStockEntry[];

  stockMovements: DailyStockMovement[];

  plantLoadsToday: Array<{
    ervNo: string | null;
    vehicleNo: string;
    full14Received: number;
    empty14Returned: number;
    full19Received: number;
    empty19Returned: number;
  }>;

  totalDailyCollection: number;
  totalDailyDeliveries: number;
}

// ── Server Action: Fetch Daily Godown Sheet ───────────────────────────────────

export async function getMonthlyDaySheet(
  year: number,
  month: number,
  day: number
): Promise<DailyGodownSheetData | { error: string }> {
  try {
    const session = await getAuthorizedSession("monthlyRecords", "read");
    if (!session || !session.agencyId) {
      return { error: "Unauthorized" };
    }

    const agencyId = session.agencyId;

    // Date boundaries for the specific day
    const dayStart = new Date(year, month - 1, day, 0, 0, 0, 0);
    const dayEnd = new Date(year, month - 1, day, 23, 59, 59, 999);

    // Start of month for cumulative calculations
    const monthStart = new Date(year, month - 1, 1, 0, 0, 0, 0);

    const dateStr = `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
    const dateISO = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

    // ── A. DailyStockRegister: Cash denominations, physical stock, godown expenses
    const stockRegister = await prisma.dailyStockRegister.findFirst({
      where: {
        agencyId,
        date: { gte: dayStart, lte: dayEnd },
      },
    });

    // Parse cash denominations
    let cashDenominations: CashDenominationEntry[] = [];
    let totalCountedCash = 0;

    const denominations = [2000, 500, 200, 100, 50, 20, 10, 1];

    if (stockRegister?.cashNotes) {
      try {
        const notes =
          typeof stockRegister.cashNotes === "string"
            ? JSON.parse(stockRegister.cashNotes)
            : (stockRegister.cashNotes as Record<string, number>);

        cashDenominations = denominations.map((d) => {
          const count = Number(notes[`n${d}`] ?? notes[String(d)] ?? 0);
          const total = d * count;
          totalCountedCash += total;
          return { denomination: d, count, total };
        });
      } catch {
        cashDenominations = denominations.map((d) => ({
          denomination: d,
          count: 0,
          total: 0,
        }));
      }
    } else {
      cashDenominations = denominations.map((d) => ({
        denomination: d,
        count: 0,
        total: 0,
      }));
    }

    // Parse physical stock
    let physicalStockData: Record<string, { full: number; empty: number }> = {};
    if (stockRegister?.physicalStock) {
      try {
        physicalStockData =
          typeof stockRegister.physicalStock === "string"
            ? JSON.parse(stockRegister.physicalStock)
            : (stockRegister.physicalStock as Record<
                string,
                { full: number; empty: number }
              >);
      } catch {
        physicalStockData = {};
      }
    }

    // Parse godown expenses from stock register
    let parsedGodownExpenses: DailyGodownExpense[] = [];
    if (stockRegister?.godownExpenses) {
      try {
        const ge =
          typeof stockRegister.godownExpenses === "string"
            ? JSON.parse(stockRegister.godownExpenses)
            : stockRegister.godownExpenses;
        if (Array.isArray(ge)) {
          parsedGodownExpenses = (
            ge as Array<{
              id?: string;
              description?: string;
              amount?: number;
            }>
          ).map((e, i) => ({
            id: e.id || String(i),
            description: e.description || "Expense",
            amount: Number(e.amount) || 0,
          }));
        }
      } catch {
        parsedGodownExpenses = [];
      }
    }

    // Also fetch from Expense table
    const dbExpenses = await prisma.expense.findMany({
      where: {
        agencyId,
        date: { gte: dayStart, lte: dayEnd },
      },
      select: {
        id: true,
        description: true,
        amount: true,
        category: true,
      },
    });

    const godownExpenses: DailyGodownExpense[] = [
      ...parsedGodownExpenses,
      ...dbExpenses.map((e) => ({
        id: e.id,
        description: e.description || e.category || "Expense",
        amount: e.amount,
      })),
    ];

    // ── B. GodownRecord: Plant truckloads received today
    const godownRecords = await prisma.godownRecord.findMany({
      where: {
        agencyId,
        entryDate: { gte: dayStart, lte: dayEnd },
        isDeleted: false,
      },
      select: {
        id: true,
        vehicleNo: true,
        ervNo: true,
        filledCylindersReceived: true,
        emptyCylindersReturned: true,
        items: true,
      },
    });

    const plantLoadsToday = godownRecords.map((gr) => {
      let full14 = 0,
        empty14 = 0,
        full19 = 0,
        empty19 = 0;

      if (gr.items) {
        try {
          const items =
            typeof gr.items === "string" ? JSON.parse(gr.items) : gr.items;
          if (Array.isArray(items)) {
            (
              items as Array<{
                productName?: string;
                filledReceived?: number;
                emptyReturned?: number;
              }>
            ).forEach((it) => {
              const pName = String(it.productName || "").toLowerCase();
              if (pName.includes("19")) {
                full19 += Number(it.filledReceived) || 0;
                empty19 += Number(it.emptyReturned) || 0;
              } else {
                full14 += Number(it.filledReceived) || 0;
                empty14 += Number(it.emptyReturned) || 0;
              }
            });
          }
        } catch {
          full14 = gr.filledCylindersReceived;
          empty14 = gr.emptyCylindersReturned;
        }
      } else {
        full14 = gr.filledCylindersReceived;
        empty14 = gr.emptyCylindersReturned;
      }

      return {
        ervNo: gr.ervNo,
        vehicleNo: gr.vehicleNo,
        full14Received: full14,
        empty14Returned: empty14,
        full19Received: full19,
        empty19Returned: empty19,
      };
    });

    // ── C. VehicleTripLog: Vehicle dispatches today
    const tripLogs = await prisma.vehicleTripLog.findMany({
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
    });

    const vehicleDispatches: VehicleDispatchRow[] = tripLogs.map((trip) => {
      let c14Full = 0,
        c14Empty = 0,
        c19Full = 0,
        c19Empty = 0,
        c5Full = 0,
        dpr = 0;

      if (trip.items) {
        try {
          const items =
            typeof trip.items === "string"
              ? JSON.parse(trip.items)
              : trip.items;
          if (Array.isArray(items)) {
            (
              items as Array<{
                productName?: string;
                loaded?: number;
                unsoldReturned?: number;
                emptyReturned?: number;
              }>
            ).forEach((it) => {
              const pName = String(it.productName || "").toLowerCase();
              const loaded = Number(it.loaded) || 0;
              const emptyRet = Number(it.emptyReturned) || 0;

              if (pName.includes("19")) {
                c19Full += loaded;
                c19Empty += emptyRet;
              } else if (pName.includes("5")) {
                c5Full += loaded;
              } else if (
                pName.includes("dpr") ||
                pName.includes("regulator")
              ) {
                dpr += loaded;
              } else {
                c14Full += loaded;
                c14Empty += emptyRet;
              }
            });
          }
        } catch {
          c14Full = trip.cylindersLoaded;
          c14Empty = trip.cylindersReturned;
        }
      } else {
        c14Full = trip.cylindersLoaded;
        c14Empty = trip.cylindersReturned;
      }

      return {
        vehicleId: trip.vehicleId,
        vehicleNo: trip.vehicle.vehicleNo,
        vehicleName: trip.vehicle.vehicleName,
        driverName: trip.vehicle.assignedTo?.name || "—",
        cylinder14Full: c14Full,
        cylinder14Empty: c14Empty,
        cylinder19Full: c19Full,
        cylinder19Empty: c19Empty,
        cylinder5Full: c5Full,
        dprQty: dpr,
        totalLoaded: c14Full + c19Full + c5Full,
        totalReturned: c14Empty + c19Empty,
      };
    });

    const totalDispatched14Full = vehicleDispatches.reduce(
      (s, v) => s + v.cylinder14Full,
      0
    );
    const totalDispatched14Empty = vehicleDispatches.reduce(
      (s, v) => s + v.cylinder14Empty,
      0
    );
    const totalDispatched19Full = vehicleDispatches.reduce(
      (s, v) => s + v.cylinder19Full,
      0
    );
    const totalDispatched19Empty = vehicleDispatches.reduce(
      (s, v) => s + v.cylinder19Empty,
      0
    );

    // Vehicle gas entries (1 cylinder per vehicle at ₹965)
    const vehicleGasEntries: VehicleGasEntry[] = tripLogs.map((trip) => ({
      vehicleId: trip.vehicleId,
      vehicleNo: trip.vehicle.vehicleNo,
      cylinderRate: 965,
      qty: 1,
    }));
    const totalVehicleGas = vehicleGasEntries.reduce(
      (s, v) => s + v.qty * v.cylinderRate,
      0
    );
    const totalGodownExpenses =
      godownExpenses.reduce((s, e) => s + e.amount, 0) + totalVehicleGas;

    // ── D. Driver Empty Dues: Cumulative from month start to this day
    // DailyClosingEmployee has no date field — filter via dailyClosing relation
    const dailyClosingEmployees = await prisma.dailyClosingEmployee.findMany({
      where: {
        agencyId,
        dailyClosing: {
          agencyId,
          date: { gte: monthStart, lte: dayEnd },
        },
      },
      select: {
        deliveryBoyId: true,
        deliveryBoy: { select: { id: true, name: true } },
        returnedQty: true,
        pendingQty: true,
        cylinderBreakdown: true,
      },
    });

    // Accumulate per driver: sum of pending dues up to today
    const driverDueMap = new Map<
      string,
      {
        name: string;
        ret14: number;
        due14: number;
        ret19: number;
        due19: number;
      }
    >();

    dailyClosingEmployees.forEach((emp) => {
      const dId = emp.deliveryBoyId;
      if (!driverDueMap.has(dId)) {
        driverDueMap.set(dId, {
          name: emp.deliveryBoy.name,
          ret14: 0,
          due14: 0,
          ret19: 0,
          due19: 0,
        });
      }
      const entry = driverDueMap.get(dId)!;

      // Parse cylinderBreakdown JSON
      if (emp.cylinderBreakdown) {
        try {
          const bd =
            typeof emp.cylinderBreakdown === "string"
              ? JSON.parse(emp.cylinderBreakdown)
              : (emp.cylinderBreakdown as Record<string, number>);
          entry.ret14 += Number(bd["returned14"] ?? bd["ret14"] ?? 0);
          entry.due14 += Number(bd["pending14"] ?? bd["due14"] ?? 0);
          entry.ret19 += Number(bd["returned19"] ?? bd["ret19"] ?? 0);
          entry.due19 += Number(bd["pending19"] ?? bd["due19"] ?? 0);
        } catch {
          entry.due14 += emp.pendingQty;
          entry.ret14 += emp.returnedQty;
        }
      } else {
        entry.due14 += emp.pendingQty;
        entry.ret14 += emp.returnedQty;
      }
    });

    // Count pending customers per driver for today
    const pendingCustomers = await prisma.deliveryRecord.findMany({
      where: {
        agencyId,
        date: { gte: dayStart, lte: dayEnd },
        pendingQty: { gt: 0 },
      },
      select: { deliveredById: true },
    });

    const pendingCountByDriver = new Map<string, number>();
    pendingCustomers.forEach((pc) => {
      pendingCountByDriver.set(
        pc.deliveredById,
        (pendingCountByDriver.get(pc.deliveredById) || 0) + 1
      );
    });

    const driverEmptyDues: DriverEmptyDueRow[] = Array.from(
      driverDueMap.entries()
    ).map(([id, val]) => ({
      driverId: id,
      driverName: val.name,
      cylinder14Returned: val.ret14,
      cylinder14Due: val.due14,
      cylinder19Returned: val.ret19,
      cylinder19Due: val.due19,
      pendingCustomerCount: pendingCountByDriver.get(id) || 0,
    }));

    const totalDue14 = driverEmptyDues.reduce((s, d) => s + d.cylinder14Due, 0);
    const totalDue19 = driverEmptyDues.reduce((s, d) => s + d.cylinder19Due, 0);

    // ── E. Physical vs Computer Stock (synced with unified stock & empty accounting)
    const [liveAsOfDayEnd, prevDaySummary] = await Promise.all([
      getAgencyLiveStockSummary(agencyId, dayEnd),
      getAgencyLiveStockSummary(agencyId, new Date(year, month - 1, day - 1, 23, 59, 59, 999)),
    ]);

    const physicalStockAudit: PhysicalStockEntry[] = liveAsOfDayEnd.products.map((prod) => {
      const phys =
        physicalStockData[prod.productId] ||
        physicalStockData[prod.productName] ||
        { full: 0, empty: 0 };
      const pFull = Number(phys.full) || 0;
      const pEmpty = prod.isCylinder ? Number(phys.empty) || 0 : 0;

      return {
        productName: prod.productName,
        physicalFull: pFull,
        physicalEmpty: pEmpty,
        computerFull: prod.totalFilled,
        computerEmpty: prod.totalEmpty,
        diffFull: pFull - prod.totalFilled,
        diffEmpty: prod.isCylinder ? pEmpty - prod.totalEmpty : 0,
      };
    });

    // ── F. Daily Stock Movements (per catalog product using productId)
    const productIdSetDay = new Set(liveAsOfDayEnd.products.map((p) => p.productId));
    const nameToIdDay = new Map(
      liveAsOfDayEnd.products.map((p) => [p.productName.trim().toLowerCase(), p.productId])
    );

    const plantInFullByProd: Record<string, number> = {};
    const plantOutEmptyByProd: Record<string, number> = {};
    for (const gr of godownRecords) {
      const parsed = parseGodownRecordItems(gr, null);
      parsed.entryItems.forEach((it) => {
        const pid = resolveProductId(it, productIdSetDay, nameToIdDay);
        if (pid) plantInFullByProd[pid] = (plantInFullByProd[pid] || 0) + it.qty;
      });
      parsed.exitItems.forEach((it) => {
        const pid = resolveProductId(it, productIdSetDay, nameToIdDay);
        if (pid) plantOutEmptyByProd[pid] = (plantOutEmptyByProd[pid] || 0) + it.qty;
      });
    }

    const stockMovements: DailyStockMovement[] = liveAsOfDayEnd.products.map((prod) => {
      const prev = prevDaySummary.byProductId[prod.productId];
      const openFull = prev?.totalFilled ?? 0;
      const openEmpty = prev?.totalEmpty ?? 0;
      const loadFull = plantInFullByProd[prod.productId] || 0;
      const loadEmpty = plantOutEmptyByProd[prod.productId] || 0;
      const dispFull = Math.max(0, openFull + loadFull - prod.totalFilled);
      const dispEmpty = prod.isCylinder
        ? Math.max(0, prod.totalEmpty - openEmpty + loadEmpty)
        : 0;

      return {
        productName: prod.productName,
        openingFull: openFull,
        openingEmpty: openEmpty,
        loadFull,
        loadEmpty,
        dispatchedFull: dispFull,
        dispatchedEmpty: dispEmpty,
        ncQty: 0,
        tvQty: 0,
        closingFull: prod.totalFilled,
        closingEmpty: prod.totalEmpty,
      };
    });

    // ── G. Daily Collection Summary
    const dailyClosing = await prisma.dailyClosing.findFirst({
      where: {
        agencyId,
        date: { gte: dayStart, lte: dayEnd },
      },
      select: {
        totalCollection: true,
        totalDeliveries: true,
        cashOnHand: true,
      },
    });

    // Digital payment breakdown from DeliveryRecords
    const dayDeliveries = await prisma.deliveryRecord.findMany({
      where: {
        agencyId,
        date: { gte: dayStart, lte: dayEnd },
      },
      select: {
        cashCollected: true,
        creditAmount: true,
        paymentMode: true,
      },
    });

    let paytm = 0,
      sap = 0,
      phonepe = 0,
      cheque = 0,
      udhariGiven = 0,
      udhariReceived = 0;

    dayDeliveries.forEach((del) => {
      const mode = (del.paymentMode || "").toUpperCase();
      const cash = del.cashCollected || 0;
      if (mode.includes("PAYTM")) paytm += cash;
      else if (mode.includes("SAP")) sap += cash;
      else if (mode.includes("PHONEPE") || mode.includes("GPAY"))
        phonepe += cash;
      else if (mode.includes("CHEQUE") || mode.includes("BANK"))
        cheque += cash;
      udhariGiven += del.creditAmount || 0;
    });

    const dayCreditEntries = await prisma.creditLedgerEntry.findMany({
      where: {
        agencyId,
        date: { gte: dayStart, lte: dayEnd },
      },
      select: { amount: true, type: true },
    });
    dayCreditEntries.forEach((e) => {
      if (e.type === "GIVEN" || e.type === "DEBIT") udhariGiven += e.amount;
      if (e.type === "RECEIVED" || e.type === "CREDIT") udhariReceived += e.amount;
    });

    const counterSalesAmount = sap;
    const counterSalesQty = Math.round(counterSalesAmount / 965);

    const cashVariance =
      totalCountedCash - (dailyClosing?.cashOnHand || 0);

    return {
      date: dateISO,
      dateStr,
      year,
      month,
      day,
      counterSalesQty,
      counterSalesRate: 965,
      counterSalesAmount,
      cashDenominations,
      totalCountedCash,
      cashVariance,
      paytmAmount: paytm,
      sapAmount: sap,
      phonepeAmount: phonepe,
      chequeAmount: cheque,
      udhariGiven,
      udhariReceived,
      godownExpenses,
      vehicleGasEntries,
      totalGodownExpenses,
      totalVehicleGas,
      vehicleDispatches,
      totalDispatched14Full,
      totalDispatched14Empty,
      totalDispatched19Full,
      totalDispatched19Empty,
      driverEmptyDues,
      totalDue14,
      totalDue19,
      physicalStockAudit,
      stockMovements,
      plantLoadsToday,
      totalDailyCollection: dailyClosing?.totalCollection || 0,
      totalDailyDeliveries: dailyClosing?.totalDeliveries || 0,
    };
  } catch (error) {
    console.error("[getMonthlyDaySheet]", error);
    return { error: "Failed to fetch daily godown sheet" };
  }
}
