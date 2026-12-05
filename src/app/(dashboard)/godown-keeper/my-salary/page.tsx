import { requirePageAccess } from "@/lib/server/guard";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Wallet } from "lucide-react";
import { MySalaryClient } from "@/components/salary/MySalaryClient";
import { fetchMySalaryData } from "@/lib/fetchMySalaryData";

export const metadata = { title: "My Salary | GasAgency" };

import { checkPermission } from "@/lib/rbac";

export default async function GodownKeeperMySalaryPage() {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("mySalary");
  const session = await getSession();
  if (!session || session.role !== "GODOWN_KEEPER" || !session.agencyId) redirect("/login");

  const isAllowed = await checkPermission(session.userId, "salaries", "read");
  if (!isAllowed) redirect("/godown-keeper");

  const { profile, drawings, advances, bonuses, requests, agency } = await fetchMySalaryData(session.userId, session.agencyId);

  return (
    <div>
      <PageHeader
        title="My Salary"
        subtitle="Your personal salary, advances, and bonus history"
        icon={<Wallet className="w-5 h-5" />}
      />
      <MySalaryClient
        profile={profile}
        drawings={drawings}
        advances={advances}
        bonuses={bonuses}
        requests={requests}
        employeeId={session.userId}
        employeeName={session.name ?? ""}
        agencyName={agency?.name ?? ""}
        agencyAddress={[agency?.address, agency?.city, agency?.state].filter(Boolean).join(", ")}
        agencyPhone={agency?.phone ?? ""}
        agencyGstin={agency?.gstin ?? ""}
      />
    </div>
  );
}
