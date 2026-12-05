import { requirePageAccess } from "@/lib/server/guard";
import { getSessionWithFeatures, requireFeature } from "@/lib/feature-gate";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { GodownInventoryClient } from "./GodownInventoryClient";

import { checkPermission } from "@/lib/rbac";

export default async function GodownInventoryPage() {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("inventory");
  const session = await getSessionWithFeatures();
  if (!session || session.role !== "GODOWN_KEEPER" || !session.agencyId) redirect("/login");
  requireFeature(session, "inventory");

  const isAllowed = await checkPermission(session.userId, "inventory", "read");
  if (!isAllowed) redirect("/godown-keeper");

  const [movements, products] = await Promise.all([
    prisma.godownInventory.findMany({
      where: { agencyId: session.agencyId, product: { is: { isCylinder: false } } },
      orderBy: { date: "desc" },
      include: {
        product: { select: { id: true, name: true } },
        recordedBy: { select: { name: true } },
      },
    }),
    prisma.product.findMany({
      where: { agencyId: session.agencyId, isActive: true, isCylinder: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);

  return (
    <GodownInventoryClient
      initialMovements={movements as Parameters<typeof GodownInventoryClient>[0]["initialMovements"]}
      products={products}
      userId={session.userId}
    />
  );
}