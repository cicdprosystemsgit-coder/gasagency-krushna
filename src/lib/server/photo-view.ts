import "server-only";

import type { Role } from "@/generated/prisma";

export const PRESIGNED_PHOTO_TTL_SECONDS = 300; // 5 minutes (V27)

export const ALLOWED_PHOTO_CONTENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
]);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Validates that an S3 key belongs strictly to the caller's agency backup folder:
 *   agencies/({AgencyName}_)?{agencyId}/backups/...
 * Rejects path traversal (`..`), backslashes, control characters, non-`agencies/` keys,
 * and other agencies' keys.
 */
export function validateAgencyPhotoKey(
  s3Key: string,
  agencyId: string,
  role: Role | string
): { ok: true } | { ok: false; status: 400 | 403; error: string } {
  if (!s3Key || typeof s3Key !== "string" || s3Key.length > 1000) {
    return { ok: false, status: 400, error: "Invalid photo key" };
  }
  if (/[\u0000-\u001F\u007F\\]/.test(s3Key) || s3Key.split("/").includes("..")) {
    return { ok: false, status: 400, error: "Invalid photo key" };
  }

  if (role === "SYSTEM_ADMIN") {
    if (!/^agencies\/[^/]+\/backups\/.+$/.test(s3Key)) {
      return { ok: false, status: 403, error: "Forbidden: Invalid photo key scope" };
    }
    return { ok: true };
  }

  if (!agencyId) {
    return { ok: false, status: 403, error: "Forbidden: No agency assigned" };
  }

  const agencyPattern = new RegExp(`^agencies\\/([^/]+_)?${escapeRegExp(agencyId)}\\/backups\\/.+$`);
  if (!agencyPattern.test(s3Key)) {
    return {
      ok: false,
      status: 403,
      error: "Forbidden: You cannot view photos belonging to another agency",
    };
  }

  return { ok: true };
}

/**
 * Allow-lists image Content-Types served from our origin so HTML/SVG/JS stored
 * in S3 can never be rendered inline from our origin.
 */
export function sanitizePhotoContentType(rawContentType: string | undefined | null): string {
  const normalized = (rawContentType ?? "").split(";")[0].trim().toLowerCase();
  if (ALLOWED_PHOTO_CONTENT_TYPES.has(normalized)) {
    return normalized;
  }
  return "image/jpeg";
}

