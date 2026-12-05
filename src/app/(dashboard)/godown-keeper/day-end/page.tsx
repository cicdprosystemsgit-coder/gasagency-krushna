import { requirePageAccess } from "@/lib/server/guard";
import { getSessionWithFeatures, requireFeature } from "@/lib/feature-gate";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { DateNavigationHeader } from "@/components/ui/DateNavigationHeader";
import { Lock } from "lucide-react";
import { checkPermission } from "@/lib/rbac";
import { getLocalDayBounds } from "@/lib/stock-accounting";
import { getGodownDayEndContext } from "@/app/actions/godown-day-end";
import { GodownDayEndClient } from "@/components/godown-keeper/GodownDayEndClient";

export const dynamic = "force-dynamic";

interface PageProps {
  searchParams?: Promise<{ date?: string }>;
}

export default async function GodownKeeperDayEndPage({ searchParams }: PageProps) {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("godownDayEnd");
  const session = await getSessionWithFeatures();
  if (!session || session.role !== "GODOWN_KEEPER") redirect("/login");
  requireFeature(session, "godown");

  const isAllowed = await checkPermission(session.userId, "godown", "read");
  if (!isAllowed) redirect("/godown-keeper");

  const params = (await searchParams) || {};
  const selectedDate = params.date || getLocalDayBounds(new Date()).dateStr;

  const res = await getGodownDayEndContext(selectedDate);
  if (res.error || !res.data) {
    redirect("/godown-keeper");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageHeader
          title="Godown Day End Stock Closing"
          subtitle="Record physical full, empty & damaged cylinders across Godown, Vehicles & Other locations before closing"
          icon={<Lock className="w-5 h-5 text-blue-600" />}
        />
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Date:</span>
          <DateNavigationHeader selectedDate={selectedDate} />
        </div>
      </div>

      <GodownDayEndClient context={res.data} userRole={session.role} />
    </div>
  );
}

