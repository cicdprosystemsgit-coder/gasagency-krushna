import { requirePageAccess } from "@/lib/server/guard";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { QrCode } from "lucide-react";
import { UpiCollectionsClient } from "./UpiCollectionsClient";

export const dynamic = "force-dynamic";

export default async function AdminUpiCollectionsPage() {
  await requirePageAccess("paymentReceipts");
  const session = await getSession();
  if (!session || !session.agencyId || !["ADMIN", "MANAGER", "CASHIER"].includes(session.role)) {
    redirect("/login");
  }

  const [accounts, drivers, rows] = await Promise.all([
    prisma.agencyUpiAccount.findMany({
      where: { agencyId: session.agencyId },
      include: { linkedPersonalAccount: { select: { name: true } } },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    }),
    prisma.user.findMany({
      where: { agencyId: session.agencyId, role: "DELIVERY_BOY" },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.upiPaymentRequest.findMany({
      where: { agencyId: session.agencyId },
      include: {
        deliveryBoy: { select: { id: true, name: true } },
        customer: { select: { name: true, phone: true, customerCode: true } },
        upiAccount: { select: { id: true, label: true, provider: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 300,
    }),
  ]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="UPI & Merchant Collections"
        subtitle="Audit direct UPI QR collections, UTR numbers, and settlement totals per merchant account and delivery boy"
        icon={<QrCode className="w-5 h-5" />}
      />
      <UpiCollectionsClient
        accounts={accounts.map((a) => ({
          id: a.id,
          label: a.label,
          upiId: a.upiId,
          provider: a.provider,
          linkedBankName: a.linkedPersonalAccount?.name ?? null,
        }))}
        drivers={drivers}
        rows={rows.map((r) => ({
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
          deliveryRecordId: r.deliveryRecordId,
          deliveryBoy: r.deliveryBoy,
          customer: r.customer,
          upiAccount: r.upiAccount,
        }))}
      />
    </div>
  );
}

