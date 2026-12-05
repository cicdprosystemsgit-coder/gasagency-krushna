import { requirePageAccess } from "@/lib/server/guard";
import { getSessionWithFeatures, requireFeature } from "@/lib/feature-gate";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Boxes } from "lucide-react";
import { OfficeInventorySection } from "@/components/ui/OfficeInventorySection";

import { checkPermission } from "@/lib/rbac";

export default async function StaffInventoryPage() {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("inventory");
  const session = await getSessionWithFeatures();
  if (!session || session.role !== "STAFF" || !session.agencyId) redirect("/login");
  requireFeature(session, "inventory");

  const isAllowed = await checkPermission(session.userId, "inventory", "read");
  if (!isAllowed) redirect("/staff");

  const godownMovements = await prisma.godownInventory.findMany({
    where: { agencyId: session.agencyId, product: { is: { isCylinder: false } } },
    orderBy: { date: "desc" },
    include: {
      product: { select: { id: true, name: true } },
      recordedBy: { select: { name: true } },
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Office Stock"
        subtitle="Products received from the godown for office use"
        icon={<Boxes className="w-5 h-5" />}
      />
      <OfficeInventorySection movements={godownMovements as Parameters<typeof OfficeInventorySection>[0]["movements"]} />
    </div>
  );
}