import { redirect } from "next/navigation";
import { ListChecks } from "lucide-react";
import { authorize } from "@/lib/server/guard";
import { getSessionWithFeatures, requireFeature } from "@/lib/feature-gate";
import { getAgencyTodayRange } from "@/lib/utils";
import { getAgencyLiveStockSummary } from "@/lib/stock-accounting";
import { PageHeader } from "@/components/ui/PageHeader";
import { ChecklistClient } from "./ChecklistClient";
import type { PriorityTaskDTO } from "@/app/actions/priority-tasks";

export const dynamic = "force-dynamic";

function toTzDateKey(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const y = parts.find((p) => p.type === "year")?.value ?? "1970";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

export default async function PriorityChecklistPage() {
  const auth = await authorize({ roles: ["ADMIN"], permission: ["personalAccounts", "read"] });
  if (!auth.ok || !auth.ctx.agencyId) redirect("/login");
  const { agencyId, db } = auth.ctx;

  const featureSession = await getSessionWithFeatures();
  if (!featureSession) redirect("/login");
  requireFeature(featureSession, "personal_accounts");

  const agency = await db.agency.findUnique({
    where: { id: agencyId },
    select: { timezone: true, themeColor: true },
  });
  const tz = agency?.timezone || "Asia/Kolkata";
  const { todayStart, todayEnd } = getAgencyTodayRange(tz);
  const todayKey = toTzDateKey(todayStart, tz);

  const [
    tasks,
    pendingSummariesCount,
    pendingLoadsCount,
    pendingRegularizationsCount,
    pendingGodownDayEndCount,
    pendingCashierReportsCount,
    stockSummary,
  ] = await Promise.all([
    db.priorityTask.findMany({
      where: { agencyId },
      orderBy: [{ status: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
      include: { createdBy: { select: { name: true } } },
    }),
    db.dailySummary.count({ where: { agencyId, status: "PENDING" } }),
    db.deliveryCountRequest.count({ where: { agencyId, status: "PENDING" } }),
    db.attendanceRegularization.count({ where: { agencyId, status: "PENDING" } }),
    db.godownDayEndReport.count({ where: { agencyId, status: { in: ["PENDING", "MANAGER_VERIFIED"] } } }),
    db.cashierVerificationReport.count({ where: { agencyId, status: { in: ["SUBMITTED", "MANAGER_ACKNOWLEDGED"] } } }),
    getAgencyLiveStockSummary(agencyId, todayEnd),
  ]);
  const lowStockCount = stockSummary.products.filter(
    (p) => Boolean(p.minStock && p.minStock > 0 && p.godownFilled + p.officeStock <= p.minStock)
  ).length;

  const serializedTasks: PriorityTaskDTO[] = tasks.map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    category: t.category,
    priority: t.priority,
    status: t.status,
    dueDate: t.dueDate ? t.dueDate.toISOString() : null,
    completedAt: t.completedAt ? t.completedAt.toISOString() : null,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    createdByName: t.createdBy?.name ?? "Admin",
  }));

  const workflows = [
    { label: "Daily summary approvals", pending: pendingSummariesCount, href: "/admin/approvals?tab=daily" },
    { label: "Delivery load requests", pending: pendingLoadsCount, href: "/admin/approvals?tab=delivery" },
    { label: "Attendance regularizations", pending: pendingRegularizationsCount, href: "/admin/attendance" },
    { label: "Godown day-end audit", pending: pendingGodownDayEndCount, href: "/admin/approvals?tab=godown-day-end" },
    { label: "Cashier verification", pending: pendingCashierReportsCount, href: "/admin/approvals?tab=cashier-reports" },
    { label: "Low-stock replenishment", pending: lowStockCount, href: "/admin/stock" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Priority Checklist"
        subtitle="Manage personal finance to-dos, payment reminders, compliance tasks, and live operational follow-ups"
        icon={<ListChecks className="w-5 h-5" />}
      />
      <ChecklistClient
        initialTasks={serializedTasks}
        workflows={workflows}
        todayKey={todayKey}
        themeColor={agency?.themeColor}
      />
    </div>
  );
}
