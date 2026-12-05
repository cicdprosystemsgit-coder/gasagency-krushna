import { redirect } from "next/navigation";
import { requirePageAccess } from "@/lib/server/guard";

export default async function AccessManagementRedirectPage() {
  await requirePageAccess("accessManagement");
  redirect("/admin/security?tab=rbac");
}
