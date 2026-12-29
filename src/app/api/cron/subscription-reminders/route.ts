import { NextRequest, NextResponse } from "next/server";
import { hasValidBearerSecret } from "@/lib/server/crypto-utils";
import { runSubscriptionExpiryReminders } from "@/lib/server/subscription-reminders";

/**
 * Daily subscription expiry reminders (docs/SUBSCRIPTION_LOCK_PLAN.md §7) — fallback trigger for
 * deployments without Inngest. Protected by CRON_SECRET bearer token (fails closed when unset).
 * Safe to call more than once a day: each reminder stage is sent once per expiry date.
 */
export async function GET(req: NextRequest) {
  if (!hasValidBearerSecret(req.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await runSubscriptionExpiryReminders();
  return NextResponse.json({ ok: true, ...result });
}
