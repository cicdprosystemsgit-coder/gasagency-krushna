import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasValidBearerSecret } from "@/lib/server/crypto-utils";

/**
 * Scheduled cleanup job — removes expired tokens from the database.
 * Call from Vercel Cron, GitHub Actions, or any scheduler.
 * Protected by CRON_SECRET bearer token (fails closed if CRON_SECRET is unset).
 */
export async function GET(req: NextRequest) {
  if (!hasValidBearerSecret(req.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [deletedBlacklist, deletedRefresh] = await Promise.all([
    // Remove expired blacklist entries (access tokens already expired naturally)
    prisma.tokenBlacklist.deleteMany({ where: { expiresAt: { lt: now } } }),
    // Remove expired tokens and revoked tokens past the 7-day reuse-detection window
    prisma.refreshToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: now } },
          { isRevoked: true, revokedAt: { lt: sevenDaysAgo } },
        ],
      },
    }),
  ]);

  return NextResponse.json({
    ok: true,
    deletedBlacklist: deletedBlacklist.count,
    deletedRefresh: deletedRefresh.count,
  });
}
