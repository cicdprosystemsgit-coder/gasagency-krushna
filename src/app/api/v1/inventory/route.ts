import { NextRequest, NextResponse } from "next/server";
import { withApiAuth, requireScope } from "../_middleware";
import { getAgencyLiveStockSummary } from "@/lib/stock-accounting";

// GET /api/v1/inventory — current live stock per product (filled & empty separated)
export async function GET(req: NextRequest) {
  return withApiAuth(req, async (agencyId, scopes) => {
    if (!requireScope(scopes, "inventory:read")) {
      return NextResponse.json({ error: "Insufficient scope: inventory:read required" }, { status: 403 });
    }

    const summary = await getAgencyLiveStockSummary(agencyId);

    const data = summary.products.map((p) => ({
      productId: p.productId,
      product: p.productName,
      isCylinder: p.isCylinder,
      unitCost: p.unitCost,
      saleRate: p.saleRate,
      godownFilled: p.godownFilled,
      godownEmpty: p.godownEmpty,
      officeStock: p.officeStock,
      netStock: p.totalFilled,
      emptyStock: p.totalEmpty,
    }));

    return NextResponse.json({
      data,
      meta: { total: data.length, timestamp: new Date().toISOString() },
    });
  });
}
