import { getSessionWithFeatures, requireFeature } from "@/lib/feature-gate";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Users } from "lucide-react";
import { StaffManagementClient } from "./StaffManagementClient";

export default async function StaffManagementPage() {
  const session = await getSessionWithFeatures();
  if (!session || session.role !== "ADMIN") redirect("/login");
  requireFeature(session, "staff_management");

  const [staff, upiAccounts] = await Promise.all([
    prisma.user.findMany({
      where: { agencyId: session.agencyId!, role: { not: "SYSTEM_ADMIN" } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, name: true, email: true, phone: true, role: true,
        customRole: true, customRoleId: true,
        isActive: true, createdAt: true, twoFactorEnabled: true,
        bankAccountNo: true, bankName: true, ifscCode: true,
        aadhaarNo: true, panNo: true, photoBase64: true,
        salaryProfile: {
          select: {
            monthlySalary: true,
            effectiveFrom: true,
            notes: true,
          }
        },
        upiAssignments: {
          select: {
            upiAccountId: true,
            isPrimary: true,
            upiAccount: {
              select: { id: true, label: true, upiId: true, provider: true, isActive: true },
            },
          },
        },
      },
    }),
    prisma.agencyUpiAccount.findMany({
      where: { agencyId: session.agencyId!, isActive: true },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      select: { id: true, label: true, upiId: true, provider: true, isDefault: true },
    }),
  ]);

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 sm:px-5 py-3.5">
        <PageHeader
          title="Staff Management"
          subtitle="Manage all staff accounts, roles and access permissions"
          icon={<Users className="w-5 h-5" />}
        />
      </div>
      <StaffManagementClient initialStaff={staff} upiAccounts={upiAccounts} />
    </div>
  );
}