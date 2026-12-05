import { requirePageAccess } from "@/lib/server/guard";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getMyEmployeeExpenses } from "@/app/actions/expenses";
import EmployeeExpenseClient from "@/app/(dashboard)/staff/expenses/EmployeeExpenseClient";

export const dynamic = "force-dynamic";

export default async function CashierExpensesPage() {
  // Server-side RBAC: honours Access Management overrides (URL access is not enough).
  await requirePageAccess("myExpenses");
  const session = await getSession();
  if (!session || session.role !== "CASHIER" || !session.agencyId) {
    redirect("/login");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { name: true, email: true, role: true },
  });

  if (!user) redirect("/login");

  const categories = await prisma.expenseCategory.findMany({
    where: { agencyId: session.agencyId, isActive: true },
    select: { id: true, name: true, color: true },
    orderBy: { name: "asc" },
  });

  const { expenses } = await getMyEmployeeExpenses();

  return (
    <EmployeeExpenseClient
      user={{ name: user.name, email: user.email, role: user.role }}
      categories={categories}
      initialExpenses={expenses as Parameters<typeof EmployeeExpenseClient>[0]["initialExpenses"]}
    />
  );
}

