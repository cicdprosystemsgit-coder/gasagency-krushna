import { requirePageAccess } from "@/lib/server/guard";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
import { PageHeader } from "@/components/ui/PageHeader";
import { PackageCheck } from "lucide-react";
import { getCylinderClosingsOverview } from "@/app/actions/cylinder-closing";
import { StaffCylinderClosingClient } from "@/components/cylinder-closing/StaffCylinderClosingClient";

interface PageProps {
  searchParams?: Promise<{ date?: string }>;
}

export default async function GodownCylinderClosingPage({ searchParams }: PageProps) {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("cylinderClosings");
  const session = await getSession();
  if (!session || session.role !== "GODOWN_KEEPER") redirect("/login");

  const params = (await searchParams) || {};
  const todayStr = new Date().toISOString().slice(0, 10);
  const selectedDate = params.date || todayStr;

  const overview = await getCylinderClosingsOverview(selectedDate);
  if ("error" in overview && overview.error) redirect("/login");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cylinder Closing & Product Verification"
        subtitle="Verify delivery boys' returned filled, empty & damaged cylinders product-by-product and submit to Admin/Manager"
        icon={<PackageCheck className="w-5 h-5" />}
      />

      <StaffCylinderClosingClient
        role="GODOWN_KEEPER"
        selectedDate={overview.dateKey!}
        initialClosings={overview.closings ?? []}
        initialAwaiting={overview.awaitingBoys ?? []}
        products={overview.products ?? []}
      />
    </div>
  );
}

