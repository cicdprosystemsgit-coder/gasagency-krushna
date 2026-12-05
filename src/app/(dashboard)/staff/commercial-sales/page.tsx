import { requirePageAccess } from "@/lib/server/guard";
import { getSessionWithFeatures, requireFeature } from "@/lib/feature-gate";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { ShoppingCart } from "lucide-react";
import { CommercialSalesClient } from "@/app/(dashboard)/admin/commercial-sales/CommercialSalesClient";

import { checkPermission } from "@/lib/rbac";

export default async function StaffCommercialSalesPage() {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("commercialSales");
  const session = await getSessionWithFeatures();
  if (!session || session.role !== "STAFF") redirect("/login");
  requireFeature(session, "commercial_sales");

  const isAllowed = await checkPermission(session.userId, "transactions", "read");
  if (!isAllowed) redirect("/staff");

  const [sales, customers, products, deliveryBoys, commercialDeliveries] = await Promise.all([
    prisma.commercialSale.findMany({
      where: { agencyId: session.agencyId! },
      orderBy: { date: "desc" },
      take: 100,
      include: {
        customer: { select: { name: true, type: true } },
        product: { select: { name: true } },
        addedBy: { select: { name: true } },
        deliveredBy: { select: { name: true } },
      },
    }),
    prisma.customer.findMany({
      where: { type: "COMMERCIAL", isActive: true, agencyId: session.agencyId! },
      orderBy: { name: "asc" },
      include: {
        deliveries: {
          orderBy: { date: "desc" },
          include: {
            product: { select: { name: true } },
            deliveredBy: { select: { name: true } },
          },
        },
      },
    }),
    prisma.product.findMany({
      where: { isActive: true, agencyId: session.agencyId! },
      orderBy: { name: "asc" },
    }),
    prisma.user.findMany({
      where: { role: "DELIVERY_BOY", isActive: true, agencyId: session.agencyId! },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.deliveryRecord.findMany({
      where: {
        agencyId: session.agencyId!,
        customer: { type: "COMMERCIAL" },
      },
      orderBy: { date: "desc" },
      include: {
        customer: { select: { name: true, type: true } },
        product: { select: { name: true, saleRate: true } },
        deliveredBy: { select: { name: true } },
      },
    }),
  ]);

  return (
    <div>
      <PageHeader title="Commercial Sales" subtitle="Manage commercial customer deliveries" icon={<ShoppingCart className="w-5 h-5" />} />
      <CommercialSalesClient
        initialSales={sales as Parameters<typeof CommercialSalesClient>[0]["initialSales"]}
        customers={customers}
        products={products}
        deliveryBoys={deliveryBoys}
        commercialDeliveries={commercialDeliveries as Parameters<typeof CommercialSalesClient>[0]["commercialDeliveries"]}
        canEdit={false}
        userId={session.userId}
      />
    </div>
  );
}