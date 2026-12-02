export interface ProfitProductRef {
  id: string;
  name: string;
  unitCost: number;
  saleRate: number;
  isCylinder?: boolean;
}

export interface ProfitDeliveryInput {
  date: Date | string;
  productId?: string | null;
  productName?: string | null;
  deliveredQty: number;
  cashCollected: number;
  creditAmount?: number | null;
  product?: Partial<ProfitProductRef> | null;
}

export interface ProfitCommercialInput {
  date: Date | string;
  productId?: string | null;
  qty: number;
  rate?: number | null;
  amount: number;
  product?: Partial<ProfitProductRef> | null;
}

export interface ProfitOfficeTxnInput {
  date: Date | string;
  type?: string | null;
  inventoryId?: string | null;
  productName?: string | null;
  qty: number;
  unitRate?: number | null;
  amount: number;
}

export interface ProfitExpenseInput {
  date?: Date | string;
  amount: number;
  category?: string | null;
}

export interface DayProfitSummary {
  dateKey: string; // YYYY-MM-DD
  deliveriesCount: number;
  qtySold: number;
  revenue: number;
  cost: number;
  profit: number;
  expenses: number;
  netProfit: number;
  serviceRevenue: number;
  serviceProfit: number;
  productBreakdown: ProductProfitBreakdownRow[];
}

export interface MonthProfitSummary {
  monthKey: string; // YYYY-MM
  domesticRevenue: number;
  commercialRevenue: number;
  officeRevenue: number;
  totalRevenue: number;
  totalCost: number;
  grossProfit: number;
  expenses: number;
  netProfit: number;
}

export interface ProductProfitBreakdownRow {
  productId: string;
  productName: string;
  isCylinder: boolean;
  unitCost: number;
  catalogSaleRate: number;
  qtySold: number;
  avgSellingRate: number;
  revenue: number;
  cost: number;
  profit: number;
  marginPercent: number;
  missingUnitCost: boolean;
}

export interface ProfitComputationResult {
  domesticRevenue: number;
  domesticCost: number;
  domesticProfit: number;
  commercialRevenue: number;
  commercialCost: number;
  commercialProfit: number;
  officeRevenue: number;
  officeCost: number;
  officeProfit: number;
  serviceRevenue: number;
  serviceProfit: number;
  totalRevenue: number;
  totalCost: number;
  grossProfit: number;
  totalExpenses: number;
  netProfit: number;
  grossMarginPercent: number;
  netMarginPercent: number;
  byDay: Map<string, DayProfitSummary>;
  byMonth: Map<string, MonthProfitSummary>;
  byProduct: ProductProfitBreakdownRow[];
  missingCostProducts: Array<{
    productId: string;
    productName: string;
    qtySold: number;
    revenue: number;
  }>;
}

function toDateObj(d: Date | string): Date {
  return d instanceof Date ? d : new Date(d);
}

export function toLocalDateKey(d: Date | string): string {
  const dt = toDateObj(d);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

export function toLocalMonthKey(d: Date | string): string {
  const dt = toDateObj(d);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

function normalizeName(name: string | null | undefined): string {
  return (name || "").trim().toLowerCase();
}

/**
 * Computes unified agency revenue, unit cost (Qty * Product.unitCost), and profit
 * uniformly across all products (cylinders, regulators, pipes, stoves, accessories)
 * and all sales channels (DeliveryRecord, CommercialSale, OfficeTransaction).
 */
export function computeProfitSummary(params: {
  products: ProfitProductRef[];
  deliveries?: ProfitDeliveryInput[];
  commercialSales?: ProfitCommercialInput[];
  officeTransactions?: ProfitOfficeTxnInput[];
  expenses?: ProfitExpenseInput[];
}): ProfitComputationResult {
  const {
    products,
    deliveries = [],
    commercialSales = [],
    officeTransactions = [],
    expenses = [],
  } = params;

  const productById = new Map<string, ProfitProductRef>();
  const productByName = new Map<string, ProfitProductRef>();

  for (const p of products) {
    productById.set(p.id, p);
    const norm = normalizeName(p.name);
    if (norm && !productByName.has(norm)) {
      productByName.set(norm, p);
    }
  }

  const byDay = new Map<string, DayProfitSummary>();
  const dayProductAgg = new Map<
    string,
    Map<
      string,
      {
        ref: ProfitProductRef;
        qtySold: number;
        revenue: number;
        cost: number;
        profit: number;
      }
    >
  >();
  const byMonth = new Map<string, MonthProfitSummary>();
  const productAgg = new Map<
    string,
    {
      ref: ProfitProductRef;
      qtySold: number;
      revenue: number;
      cost: number;
      profit: number;
    }
  >();

  // Pre-seed active products so ordering stays deterministic if needed, or aggregate on sales
  function getDayBucket(d: Date | string): DayProfitSummary {
    const key = toLocalDateKey(d);
    let bucket = byDay.get(key);
    if (!bucket) {
      bucket = {
        dateKey: key,
        deliveriesCount: 0,
        qtySold: 0,
        revenue: 0,
        cost: 0,
        profit: 0,
        expenses: 0,
        netProfit: 0,
        serviceRevenue: 0,
        serviceProfit: 0,
        productBreakdown: [],
      };
      byDay.set(key, bucket);
    }
    return bucket;
  }

  function getMonthBucket(d: Date | string): MonthProfitSummary {
    const key = toLocalMonthKey(d);
    let bucket = byMonth.get(key);
    if (!bucket) {
      bucket = {
        monthKey: key,
        domesticRevenue: 0,
        commercialRevenue: 0,
        officeRevenue: 0,
        totalRevenue: 0,
        totalCost: 0,
        grossProfit: 0,
        expenses: 0,
        netProfit: 0,
      };
      byMonth.set(key, bucket);
    }
    return bucket;
  }

  function resolveProduct(
    id: string | null | undefined,
    name: string | null | undefined,
    inlineProd?: Partial<ProfitProductRef> | null
  ): ProfitProductRef | null {
    if (id && productById.has(id)) return productById.get(id)!;
    const norm = normalizeName(name || inlineProd?.name);
    if (norm && productByName.has(norm)) return productByName.get(norm)!;
    if (inlineProd && (inlineProd.unitCost !== undefined || inlineProd.saleRate !== undefined)) {
      return {
        id: inlineProd.id || id || `inline:${norm || "unknown"}`,
        name: inlineProd.name || name || "Product",
        unitCost: Number(inlineProd.unitCost) || 0,
        saleRate: Number(inlineProd.saleRate) || 0,
        isCylinder: Boolean(inlineProd.isCylinder),
      };
    }
    return null;
  }

  function recordSale(opts: {
    date: Date | string;
    channel: "DOMESTIC" | "COMMERCIAL" | "OFFICE";
    product: ProfitProductRef | null;
    qty: number;
    revenue: number;
    countDelivery?: boolean;
  }): { cost: number; profit: number } {
    const unitCost = opts.product ? Number(opts.product.unitCost) || 0 : 0;
    const cost = opts.product ? opts.qty * unitCost : 0;
    const profit = opts.revenue - cost;

    const day = getDayBucket(opts.date);
    if (opts.countDelivery) {
      day.deliveriesCount += opts.qty;
    }
    day.qtySold += opts.qty;
    day.revenue += opts.revenue;
    day.cost += cost;
    day.profit += profit;

    const month = getMonthBucket(opts.date);
    if (opts.channel === "DOMESTIC") month.domesticRevenue += opts.revenue;
    else if (opts.channel === "COMMERCIAL") month.commercialRevenue += opts.revenue;
    else month.officeRevenue += opts.revenue;
    month.totalRevenue += opts.revenue;
    month.totalCost += cost;
    month.grossProfit += profit;

    if (opts.product && (opts.qty > 0 || opts.revenue > 0)) {
      const updateAgg = (
        map: Map<string, { ref: ProfitProductRef; qtySold: number; revenue: number; cost: number; profit: number }>
      ) => {
        const existing = map.get(opts.product!.id);
        if (existing) {
          existing.qtySold += opts.qty;
          existing.revenue += opts.revenue;
          existing.cost += cost;
          existing.profit += profit;
        } else {
          map.set(opts.product!.id, {
            ref: opts.product!,
            qtySold: opts.qty,
            revenue: opts.revenue,
            cost,
            profit,
          });
        }
      };

      updateAgg(productAgg);

      let dMap = dayProductAgg.get(day.dateKey);
      if (!dMap) {
        dMap = new Map();
        dayProductAgg.set(day.dateKey, dMap);
      }
      updateAgg(dMap);
    } else if (!opts.product && opts.revenue > 0) {
      day.serviceRevenue += opts.revenue;
      day.serviceProfit += profit;
    }

    return { cost, profit };
  }

  let domesticRevenue = 0;
  let domesticCost = 0;
  let domesticProfit = 0;

  for (const d of deliveries) {
    const prod = resolveProduct(d.productId, d.productName, d.product);
    const qty = Math.max(0, Number(d.deliveredQty) || 0);
    const paidPlusCredit = (Number(d.cashCollected) || 0) + (Number(d.creditAmount) || 0);
    const revenue = paidPlusCredit > 0 ? paidPlusCredit : qty * (Number(prod?.saleRate) || 0);

    if (qty <= 0 && revenue <= 0) continue;

    const res = recordSale({
      date: d.date,
      channel: "DOMESTIC",
      product: prod,
      qty,
      revenue,
      countDelivery: true,
    });
    domesticRevenue += revenue;
    domesticCost += res.cost;
    domesticProfit += res.profit;
  }

  let commercialRevenue = 0;
  let commercialCost = 0;
  let commercialProfit = 0;

  for (const c of commercialSales) {
    const prod = resolveProduct(c.productId, undefined, c.product);
    const qty = Math.max(0, Number(c.qty) || 0);
    const fallbackRate = (Number(c.rate) || 0) > 0 ? Number(c.rate) : Number(prod?.saleRate) || 0;
    const revenue = (Number(c.amount) || 0) > 0 ? Number(c.amount) : qty * fallbackRate;

    if (qty <= 0 && revenue <= 0) continue;

    const res = recordSale({
      date: c.date,
      channel: "COMMERCIAL",
      product: prod,
      qty,
      revenue,
    });
    commercialRevenue += revenue;
    commercialCost += res.cost;
    commercialProfit += res.profit;
  }

  let officeRevenue = 0;
  let officeCost = 0;
  let officeProfit = 0;
  let serviceRevenue = 0;
  let serviceProfit = 0;

  for (const tx of officeTransactions) {
    const prod = resolveProduct(tx.inventoryId, tx.productName);
    const rawQty = Number(tx.qty);
    const qty = rawQty > 0 ? rawQty : prod || (Number(tx.amount) || 0) > 0 ? 1 : 0;
    const fallbackRate = (Number(tx.unitRate) || 0) > 0 ? Number(tx.unitRate) : Number(prod?.saleRate) || 0;
    const revenue = (Number(tx.amount) || 0) > 0 ? Number(tx.amount) : qty * fallbackRate;

    if (revenue <= 0 && !prod) continue;

    const res = recordSale({
      date: tx.date,
      channel: "OFFICE",
      product: prod,
      qty,
      revenue,
    });
    officeRevenue += revenue;
    officeCost += res.cost;
    officeProfit += res.profit;

    if (!prod) {
      serviceRevenue += revenue;
      serviceProfit += res.profit;
    }
  }

  let totalExpenses = 0;
  for (const exp of expenses) {
    const amt = Number(exp.amount) || 0;
    totalExpenses += amt;
    if (exp.date) {
      const day = getDayBucket(exp.date);
      day.expenses += amt;
      const month = getMonthBucket(exp.date);
      month.expenses += amt;
    }
  }

  const formatProductBreakdown = (
    map: Map<string, { ref: ProfitProductRef; qtySold: number; revenue: number; cost: number; profit: number }>
  ): ProductProfitBreakdownRow[] =>
    Array.from(map.values())
      .map(({ ref, qtySold, revenue, cost, profit }) => ({
        productId: ref.id,
        productName: ref.name,
        isCylinder: Boolean(ref.isCylinder),
        unitCost: Number(ref.unitCost) || 0,
        catalogSaleRate: Number(ref.saleRate) || 0,
        qtySold,
        avgSellingRate: qtySold > 0 ? revenue / qtySold : Number(ref.saleRate) || 0,
        revenue,
        cost,
        profit,
        marginPercent: revenue > 0 ? (profit / revenue) * 100 : 0,
        missingUnitCost: (Number(ref.unitCost) || 0) <= 0 && qtySold > 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

  for (const day of byDay.values()) {
    day.netProfit = day.profit - day.expenses;
    const dMap = dayProductAgg.get(day.dateKey);
    day.productBreakdown = dMap ? formatProductBreakdown(dMap) : [];
  }
  for (const month of byMonth.values()) {
    month.netProfit = month.grossProfit - month.expenses;
  }

  const totalRevenue = domesticRevenue + commercialRevenue + officeRevenue;
  const totalCost = domesticCost + commercialCost + officeCost;
  const grossProfit = totalRevenue - totalCost;
  const netProfit = grossProfit - totalExpenses;

  const byProduct: ProductProfitBreakdownRow[] = formatProductBreakdown(productAgg);

  const missingCostProducts = byProduct
    .filter((p) => p.missingUnitCost)
    .map((p) => ({
      productId: p.productId,
      productName: p.productName,
      qtySold: p.qtySold,
      revenue: p.revenue,
    }));

  return {
    domesticRevenue,
    domesticCost,
    domesticProfit,
    commercialRevenue,
    commercialCost,
    commercialProfit,
    officeRevenue,
    officeCost,
    officeProfit,
    serviceRevenue,
    serviceProfit,
    totalRevenue,
    totalCost,
    grossProfit,
    totalExpenses,
    netProfit,
    grossMarginPercent: totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0,
    netMarginPercent: totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0,
    byDay,
    byMonth,
    byProduct,
    missingCostProducts,
  };
}

