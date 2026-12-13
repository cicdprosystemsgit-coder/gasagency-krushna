import { getSessionWithFeatures, requireFeature } from "@/lib/feature-gate";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { ArrowRightLeft } from "lucide-react";
import { TransferClient } from "./TransferClient";

export default async function TransferPage() {
  const session = await getSessionWithFeatures();
  if (!session || session.role !== "ADMIN" || !session.agencyId) redirect("/login");
  requireFeature(session, "fund_transfer");

  // Fetch active accounts of the agency
  const accounts = await prisma.personalAccount.findMany({
    where: { agencyId: session.agencyId, isActive: true },
    orderBy: { name: "asc" },
  });

  return (
    <div>
      <PageHeader
        title="Fund Transfer Command"
        subtitle="Transfer funds atomically between personal wallets, cash boxes, and official agency accounts"
        icon={<ArrowRightLeft className="w-5 h-5" />}
      />

      <TransferClient accounts={accounts} />
    </div>
  );
}