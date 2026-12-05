import { requirePageAccess } from "@/lib/server/guard";
import { getSessionWithFeatures, requireFeature } from "@/lib/feature-gate";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { FileText } from "lucide-react";
import { GstInvoicingClient } from "./GstInvoicingClient";
import { getProductStockMap } from "@/app/actions/gst-invoicing";

import { checkPermission } from "@/lib/rbac";

export default async function StaffGstInvoicingPage() {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("gstInvoices");
  const session = await getSessionWithFeatures();
  if (!session || session.role !== "STAFF" || !session.agencyId) redirect("/login");
  requireFeature(session, "gst_invoicing");

  const isAllowed = await checkPermission(session.userId, "gstInvoices", "read");
  if (!isAllowed) redirect("/staff");

  const [invoices, customers, products, agency, stockMap] = await Promise.all([
    prisma.gstInvoice.findMany({
      where: { agencyId: session.agencyId },
      orderBy: { date: "desc" },
      take: 50,
    }),
    prisma.customer.findMany({
      where: { isActive: true, agencyId: session.agencyId, type: "COMMERCIAL" },
      orderBy: { name: "asc" },
      take: 200,
    }),
    prisma.product.findMany({
      where: { isActive: true, agencyId: session.agencyId },
      orderBy: { name: "asc" },
    }),
    prisma.agency.findUnique({ where: { id: session.agencyId } }),
    getProductStockMap(session.agencyId),
  ]);

  const agencyInfo = {
    name:    agency?.name    ?? "",
    address: agency?.address ?? "",
    city:    agency?.city    ?? "",
    state:   agency?.state   ?? "",
    phone:   agency?.phone   ?? "",
    gstin:   agency?.gstin   ?? "",
  };

  return (
    <div>
      <PageHeader
        title="GST Invoicing"
        subtitle="Generate GST invoices for commercial customers"
        icon={<FileText className="w-5 h-5" />}
      />
      <GstInvoicingClient
        initialInvoices={invoices}
        customers={customers}
        products={products}
        agencyInfo={agencyInfo}
        stockMap={stockMap}
      />
    </div>
  );
}