import { getSessionWithFeatures, requireFeature } from "@/lib/feature-gate";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Percent } from "lucide-react";
import { getTaxSummary } from "@/app/actions/tax-summary";
import { TaxSummaryClient } from "./TaxSummaryClient";

interface PageProps {
  searchParams: Promise<{ fy?: string }>;
}

export default async function TaxSummaryPage({ searchParams }: PageProps) {
  const session = await getSessionWithFeatures();
  if (!session || session.role !== "ADMIN" || !session.agencyId) redirect("/login");
  requireFeature(session, "tax_itr_summary");

  // Determine default financial year
  const now = new Date();
  const currentYear = now.getFullYear();
  const startYear = now.getMonth() < 3 ? currentYear - 1 : currentYear;
  const defaultFY = `${startYear}-${(startYear + 1).toString().slice(-2)}`;

  const params = await searchParams;
  const financialYear = params.fy || defaultFY;

  const data = await getTaxSummary(financialYear);

  return (
    <div>
      <PageHeader
        title="Tax & ITR Summary"
        subtitle="Consolidated financial year statement for accounting and tax audits"
        icon={<Percent className="w-6 h-6 text-indigo-600" />}
      />

      <TaxSummaryClient initialData={data} defaultFY={financialYear} />
    </div>
  );
}