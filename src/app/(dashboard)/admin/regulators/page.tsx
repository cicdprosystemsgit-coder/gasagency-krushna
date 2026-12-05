import { getRegulatorRecords } from "@/app/actions/regulators";
import { requirePageAccess } from "@/lib/server/guard";
import { RegulatorsClient } from "./RegulatorsClient";

export default async function AdminRegulatorsPage() {
  await requirePageAccess("regulators");
  const records = await getRegulatorRecords();
  return <RegulatorsClient records={records} />;
}