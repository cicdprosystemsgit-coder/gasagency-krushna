import { requirePageAccess } from "@/lib/server/guard";
import { getSessionWithFeatures } from "@/lib/feature-gate";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { PaymentReceiptsClient } from "@/app/(dashboard)/admin/payment-receipts/PaymentReceiptsClient";

export default async function CashierPaymentReceiptsPage() {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("paymentReceipts");
  const session = await getSessionWithFeatures();
  if (!session || session.role !== "CASHIER" || !session.agencyId) {
    redirect("/login");
  }

  const [receipts, customers] = await Promise.all([
    prisma.paymentReceipt.findMany({
      where: { agencyId: session.agencyId },
      include: {
        customer: { select: { name: true, phone: true } },
        collectedBy: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.customer.findMany({
      where: { agencyId: session.agencyId, isActive: true },
      select: { id: true, name: true, phone: true, customerCode: true },
      orderBy: { name: "asc" },
      take: 200,
    }),
  ]);

  return (
    <PaymentReceiptsClient
      receipts={JSON.parse(JSON.stringify(receipts))}
      customers={customers}
      role={session.role}
    />
  );
}

