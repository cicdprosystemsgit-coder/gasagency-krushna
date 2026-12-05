import { requirePageAccess } from "@/lib/server/guard";
import { getSessionWithFeatures, requireFeature } from "@/lib/feature-gate";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { EmployeeLeaveClient } from "@/app/(dashboard)/staff/leave-management/EmployeeLeaveClient";

import { checkPermission } from "@/lib/rbac";

export default async function DeliveryBoyLeavePage() {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("leaves");
  const session = await getSessionWithFeatures();
  if (!session || session.role !== "DELIVERY_BOY" || !session.agencyId) redirect("/login");
  requireFeature(session, "leave_management");

  const isAllowed = await checkPermission(session.userId, "leaves", "read");
  if (!isAllowed) redirect("/delivery-boy");

  const leaves = await prisma.leaveRequest.findMany({
    where: { employeeId: session.userId, agencyId: session.agencyId },
    include: { reviewedBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <EmployeeLeaveClient
      initialLeaves={leaves as Parameters<typeof EmployeeLeaveClient>[0]["initialLeaves"]}
      employeeName={session.name}
    />
  );
}