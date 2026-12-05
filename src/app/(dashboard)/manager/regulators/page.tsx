import { requirePageAccess } from "@/lib/server/guard";
import { getRegulatorRecords } from "@/app/actions/regulators";
import { RegulatorsClient } from "../../admin/regulators/RegulatorsClient";

export default async function ManagerRegulatorsPage() {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("regulators");
  const records = await getRegulatorRecords();
  return <RegulatorsClient records={records} />;
}