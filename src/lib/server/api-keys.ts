import "server-only";

import crypto from "crypto";
import { prisma } from "@/lib/prisma";

/**
 * Validates an external developer API key (gak_...).
 * Server-only: previously an exported server action, which made it an
 * unauthenticated, un-rate-limited key-guessing oracle.
 */
export async function validateApiKey(rawKey: string): Promise<{
  valid: boolean;
  keyId?: string;
  agencyId?: string;
  scopes?: string[];
}> {
  if (typeof rawKey !== "string" || !rawKey.startsWith("gak_") || rawKey.length > 200) {
    return { valid: false };
  }

  const keyHash = crypto.createHash("sha256").update(rawKey).digest("hex");

  const key = await prisma.apiKey.findFirst({
    where: { keyHash, isActive: true },
    select: { id: true, agencyId: true, scopes: true, expiresAt: true, agency: { select: { status: true } } },
  });

  if (!key) return { valid: false };
  if (key.expiresAt && key.expiresAt < new Date()) return { valid: false };
  if (key.agency.status !== "ACTIVE") return { valid: false };

  // Update last-used timestamp asynchronously
  prisma.apiKey
    .update({ where: { id: key.id }, data: { lastUsedAt: new Date() } })
    .catch(() => {});

  return { valid: true, keyId: key.id, agencyId: key.agencyId, scopes: key.scopes };
}
