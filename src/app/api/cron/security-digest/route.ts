import { NextRequest, NextResponse } from "next/server";
import { hasValidBearerSecret } from "@/lib/server/crypto-utils";
import { runDailySecurityDigest } from "@/lib/server/security-alerts";

/**
 * Daily security digest & overdue backup alert endpoint.
 * Protected by CRON_SECRET bearer token (fails closed when unset).
 */
export async function GET(req: NextRequest) {
  if (!hasValidBearerSecret(req.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const digest = await runDailySecurityDigest();
  return NextResponse.json({ ok: true, ...digest });
}

