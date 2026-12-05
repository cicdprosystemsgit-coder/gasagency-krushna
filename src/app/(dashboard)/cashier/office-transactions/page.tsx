import { requirePageAccess } from "@/lib/server/guard";
import { getSessionWithFeatures, requireFeature } from "@/lib/feature-gate";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Receipt } from "lucide-react";
import { OfficeTransactionsClient } from "@/app/(dashboard)/admin/office-transactions/OfficeTransactionsClient";
import { getProductStockMap } from "@/app/actions/gst-invoicing";
import { checkPermission } from "@/lib/rbac";

export default async function CashierOfficeTransactionsPage() {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("transactions");
  const session = await getSessionWithFeatures();
  if (!session || session.role !== "CASHIER") redirect("/login");
  requireFeature(session, "office_transactions");

  const isAllowed = await checkPermission(session.userId, "transactions", "read");
  if (!isAllowed) redirect("/cashier");

  const [transactions, products, stockMap, customers] = await Promise.all([
    prisma.officeTransaction.findMany({
      where: { agencyId: session.agencyId! },
      orderBy: { date: "desc" },
      take: 100,
      include: {
        product: { select: { name: true } },
        addedBy: { select: { name: true } },
        customer: { select: { name: true, phone: true } },
      },
    }),
    prisma.product.findMany({ where: { agencyId: session.agencyId!, isActive: true }, orderBy: { name: "asc" } }),
    getProductStockMap(session.agencyId!),
    prisma.customer.findMany({
      where: { agencyId: session.agencyId!, isActive: true },
      select: {
        id: true,
        name: true,
        phone: true,
        address: true,
        type: true,
        customerCode: true,
        contactPerson: true,
        businessType: true,
      },
      orderBy: { name: "asc" },
      take: 200,
    }),
  ]);

  return (
    <div>
      <PageHeader title="Office Transactions" subtitle="Counter cash & digital payment records" icon={<Receipt className="w-5 h-5" />} />
      <OfficeTransactionsClient
        initialTransactions={transactions as Parameters<typeof OfficeTransactionsClient>[0]["initialTransactions"]}
        products={products}
        stockMap={stockMap}
        customers={customers}
        userId={session.userId}
        canEdit={false}
      />
    </div>
  );
}

