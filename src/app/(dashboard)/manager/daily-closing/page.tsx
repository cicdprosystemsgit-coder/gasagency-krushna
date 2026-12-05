import { requirePageAccess } from "@/lib/server/guard";
import { getSessionWithFeatures, requireFeature } from "@/lib/feature-gate";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { ClipboardCheck } from "lucide-react";
import { ManagerDailyClosingClient } from "./ManagerDailyClosingClient";
import { enrichClosingsWithOnlineBreakdown } from "@/lib/daily-closing-helpers";

export default async function ManagerDailyClosingPage() {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("dailyClosings");
  const session = await getSessionWithFeatures();
  if (!session || session.role !== "MANAGER") redirect("/login");
  requireFeature(session, "daily_closing");

  const closings = await prisma.dailyClosing.findMany({
    where: { agencyId: session.agencyId! },
    orderBy: { date: "desc" },
    include: {
      cashierVerifiedBy: { select: { id: true, name: true } },
      cashierReport: {
        select: {
          id: true,
          status: true,
          hadEdits: true,
          editReason: true,
          grandVerifiedTotal: true,
          cashierNotes: true,
          submittedAt: true,
        },
      },
      employeeClosings: {
        include: {
          deliveryBoy: {
            select: { id: true, name: true },
          },
        },
        orderBy: {
          deliveryBoy: { name: "asc" },
        },
      },
    },
    take: 30,
  });

  // Serialize dates to prevent SSR errors
  const serializedClosings = closings.map((c) => ({
    ...c,
    date: c.date.toISOString(),
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
    managerApprovedAt: c.managerApprovedAt?.toISOString() || null,
    adminApprovedAt: c.adminApprovedAt?.toISOString() || null,
    cashVerifiedAt: c.cashVerifiedAt?.toISOString() || null,
    cashierVerifiedAt: c.cashierVerifiedAt?.toISOString() || null,
    cashierReport: c.cashierReport
      ? {
          ...c.cashierReport,
          submittedAt: c.cashierReport.submittedAt.toISOString(),
        }
      : null,
    employeeClosings: c.employeeClosings.map((ec) => ({
      ...ec,
      createdAt: ec.createdAt.toISOString(),
      updatedAt: ec.updatedAt.toISOString(),
      editedAt: ec.editedAt?.toISOString() || null,
      submittedAt: ec.submittedAt?.toISOString() || null,
      managerVerifiedAt: ec.managerVerifiedAt?.toISOString() || null,
      adminConfirmedAt: ec.adminConfirmedAt?.toISOString() || null,
      cylinderBreakdown: ec.cylinderBreakdown as any,
    })),
  }));

  const enrichedClosings = await enrichClosingsWithOnlineBreakdown(
    session.agencyId!,
    serializedClosings
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Closing"
        subtitle="Review end-of-day closing records and reconcile delivery boy cash"
        icon={<ClipboardCheck className="w-5 h-5" />}
      />
      <ManagerDailyClosingClient
        initialClosings={enrichedClosings as any}
        role={session.role}
      />
    </div>
  );
}