import { redirect } from "next/navigation";
import { getSubscriptionOverview } from "@/app/actions/subscription";
import { SubscriptionsDashboardClient } from "./SubscriptionsDashboardClient";

export const dynamic = "force-dynamic";

export default async function SubscriptionsPage() {
  const result = await getSubscriptionOverview();
  if ("error" in result) redirect("/login");

  return <SubscriptionsDashboardClient stats={result.stats} agencies={result.agencies} />;
}
