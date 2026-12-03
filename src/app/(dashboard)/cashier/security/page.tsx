import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { TwoFactorSecurityView } from "@/components/auth/TwoFactorSecurityView";

export default async function CashierSecurityPage() {
  const session = await getSession();
  if (!session || session.role !== "CASHIER") redirect("/login");

  return <TwoFactorSecurityView roleName="Cashier" userName={session.name} />;
}

