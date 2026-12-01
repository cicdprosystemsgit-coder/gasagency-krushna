import { getSessionWithFeatures, requireFeature } from "@/lib/feature-gate";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { ClipboardCheck } from "lucide-react";
import { StockRegisterClient } from "./StockRegisterClient";
import { getDailyStockRegisterData } from "@/app/actions/daily-stock-register";
import { getLocalDayBounds, sortCatalogProducts } from "@/lib/stock-accounting";

interface PageProps {
  searchParams: Promise<{ date?: string }>;
}

export default async function AdminStockPage({ searchParams }: PageProps) {
  const session = await getSessionWithFeatures();
  if (!session || !["ADMIN", "MANAGER", "GODOWN_KEEPER", "STAFF"].includes(session.role)) {
    redirect("/login");
  }
  requireFeature(session, "stock");

  const resolvedParams = await searchParams;
  const targetDate = resolvedParams?.date || getLocalDayBounds(new Date()).dateStr;

  const [registerData, rawProducts] = await Promise.all([
    getDailyStockRegisterData(targetDate),
    prisma.product.findMany({
      where: { agencyId: session.agencyId!, isActive: true, isDeleted: false },
      select: {
        id: true,
        name: true,
        unitCost: true,
        saleRate: true,
        isCylinder: true,
        sortOrder: true,
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const products = sortCatalogProducts(rawProducts);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stock Register & Daily Tally"
        subtitle="Comprehensive live cylinder stock accounting, staff empty ledger, and cash breakdown"
        icon={<ClipboardCheck className="w-5 h-5 text-blue-600" />}
      />

      <StockRegisterClient
        initialDate={targetDate}
        initialData={registerData as any}
        products={products}
        userRole={session.role}
      />
    </div>
  );
}
