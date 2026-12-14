import { Suspense } from "react";
import { getSessionWithFeatures, requireFeature } from "@/lib/feature-gate";
import { authorize } from "@/lib/server/guard";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { BookOpen } from "lucide-react";
import {
  ApprovalsClient,
  type DeliveryCountRequestItem,
  type EmployeeExpenseItem,
  type LeaveRequest,
  type SalaryRequest,
  type Summary,
} from "./ApprovalsClient";
import { getGodownDayEndReports } from "@/app/actions/godown-day-end";
import { getCashierVerificationReportsList } from "@/app/actions/cashier-verification";
import type { GodownDayEndReportDTO } from "@/lib/godown-day-end-types";

export const dynamic = "force-dynamic";

export default async function ApprovalsPage() {
  const auth = await authorize({ roles: ["ADMIN", "MANAGER"] });
  if (!auth.ok || !auth.ctx.agencyId) redirect("/login");
  const { agencyId, role, userId, db } = auth.ctx;

  const featureSession = await getSessionWithFeatures();
  if (!featureSession) redirect("/login");
  requireFeature(featureSession, "approvals");

  const [summaries, salaryRequests, leaveRequests, employeeExpenses, deliveryRequests, godownDayEnds, cashierReportsRes] = await Promise.all([
    db.dailySummary.findMany({
      where: { agencyId },
      orderBy: { createdAt: "desc" },
      include: {
        submittedBy: { select: { name: true, role: true } },
        approvedByManager: { select: { name: true } },
        approvedByAdmin: { select: { name: true } },
      },
      take: 100,
    }),
    db.salaryPaymentRequest.findMany({
      where: { agencyId },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        employee: { select: { name: true, role: true } },
        requestedBy: { select: { name: true, role: true } },
        reviewedBy: { select: { name: true } },
        managerReviewedBy: { select: { name: true } },
      },
    }),
    db.leaveRequest.findMany({
      where: { agencyId },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        employee: { select: { id: true, name: true, role: true } },
        reviewedBy: { select: { name: true } },
      },
    }),
    db.employeeExpense.findMany({
      where: { agencyId },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        submittedBy: { select: { name: true, email: true, role: true } },
        expenseCategory: { select: { name: true, color: true } },
        manager: { select: { name: true } },
        admin: { select: { name: true } },
      },
    }),
    db.deliveryCountRequest.findMany({
      where: { agencyId },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        requestedBy: { select: { id: true, name: true, phone: true } },
        reviewedBy: { select: { name: true } },
        fulfilledBy: { select: { name: true } },
      },
    }),
    getGodownDayEndReports(50),
    getCashierVerificationReportsList(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approvals Hub"
        subtitle="Review and approve daily summaries, delivery count loads, salary requests, leave applications & expense claims"
        icon={<BookOpen className="w-5 h-5" />}
      />
      <Suspense fallback={null}>
        <ApprovalsClient
          initialSummaries={summaries as unknown as Summary[]}
          initialSalaryRequests={salaryRequests as unknown as SalaryRequest[]}
          initialLeaveRequests={leaveRequests as unknown as LeaveRequest[]}
          initialEmployeeExpenses={employeeExpenses as unknown as EmployeeExpenseItem[]}
          initialDeliveryRequests={deliveryRequests as unknown as DeliveryCountRequestItem[]}
          initialGodownDayEnds={godownDayEnds as unknown as GodownDayEndReportDTO[]}
          initialCashierReports={cashierReportsRes.reports}
          role={role}
          userId={userId}
        />
      </Suspense>
    </div>
  );
}