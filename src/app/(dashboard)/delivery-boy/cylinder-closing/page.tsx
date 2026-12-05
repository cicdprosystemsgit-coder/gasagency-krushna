import { requirePageAccess } from "@/lib/server/guard";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
import { PageHeader } from "@/components/ui/PageHeader";
import { Package } from "lucide-react";
import { getDeliveryBoyCylinderClosingForDate } from "@/app/actions/cylinder-closing";
import { DeliveryBoyCylinderClosingClient } from "./DeliveryBoyCylinderClosingClient";

interface PageProps {
  searchParams?: Promise<{ date?: string }>;
}

export default async function DeliveryBoyCylinderClosingPage({ searchParams }: PageProps) {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("cylinderClosings");
  const session = await getSession();
  if (!session || session.role !== "DELIVERY_BOY") redirect("/login");

  const params = (await searchParams) || {};
  const todayStr = new Date().toISOString().slice(0, 10);
  const selectedDate = params.date || todayStr;

  const data = await getDeliveryBoyCylinderClosingForDate(selectedDate);
  if ("error" in data && data.error) redirect("/login");

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Cylinder Closing"
        subtitle="Submit your daily loaded, delivered, pending, filled return & empty return cylinders before godown entry"
        icon={<Package className="w-5 h-5" />}
      />

      <DeliveryBoyCylinderClosingClient
        selectedDate={data.dateKey!}
        baseline={data.baseline!}
        existingClosing={data.existingClosing ?? null}
        existingClosings={data.existingClosings ?? []}
        pastClosings={data.pastClosings ?? []}
        products={data.products ?? []}
      />
    </div>
  );
}

