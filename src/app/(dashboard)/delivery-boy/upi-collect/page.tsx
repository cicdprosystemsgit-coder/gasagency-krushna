import { requirePageAccess } from "@/lib/server/guard";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { checkPermission } from "@/lib/rbac";
import { PageHeader } from "@/components/ui/PageHeader";
import { QrCode } from "lucide-react";
import { UpiCollectClient } from "./UpiCollectClient";
import { resolveDeliveryBoyUpiAccounts } from "@/lib/server/upi-accounts";

export const dynamic = "force-dynamic";

export default async function DeliveryBoyUpiCollectPage() {
  await requirePageAccess("myDeliveries");
  const session = await getSession();
  if (!session || session.role !== "DELIVERY_BOY" || !session.agencyId) {
    redirect("/login");
  }

  const isAllowed = await checkPermission(session.userId, "deliveries", "read");
  if (!isAllowed) redirect("/delivery-boy");

  const [upiSelection, customers, requests] = await Promise.all([
    resolveDeliveryBoyUpiAccounts(prisma, session.agencyId, session.userId),
    prisma.customer.findMany({
      where: { agencyId: session.agencyId, isActive: true, isDeleted: false },
      select: { id: true, name: true, phone: true, customerCode: true },
      orderBy: { name: "asc" },
      take: 1000,
    }),
    prisma.upiPaymentRequest.findMany({
      where: { agencyId: session.agencyId, deliveryBoyId: session.userId },
      include: {
        customer: { select: { name: true, phone: true, customerCode: true } },
        upiAccount: { select: { id: true, label: true, provider: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  const serializedRequests = requests.map((r) => ({
    id: r.id,
    amount: r.amount,
    upiId: r.upiId,
    merchantName: r.merchantName,
    txnRef: r.txnRef,
    paymentApp: r.paymentApp,
    status: r.status,
    utrNo: r.utrNo,
    note: r.note,
    confirmedAt: r.confirmedAt ? r.confirmedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    customer: r.customer,
    upiAccount: r.upiAccount,
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Collect UPI Payment (QR)"
        subtitle="Enter amount to generate a direct UPI QR code for your assigned merchant account"
        icon={<QrCode className="w-5 h-5" />}
      />
      <UpiCollectClient
        upiSelection={upiSelection}
        customers={customers}
        initialRequests={serializedRequests}
      />
    </div>
  );
}
