/**
 * src/lib/photo-utils.ts
 * Utilities for formatting delivery proof photo URLs for browser viewing and downloads.
 */

export function isGoogleDriveUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  if (rawUrl.startsWith("gdrive:") || rawUrl.startsWith("/api/expense-receipts/view")) return true;
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname === "drive.google.com" || parsed.hostname === "docs.google.com";
  } catch {
    return false;
  }
}

/**
 * Returns a displayable URL for any delivery proof photo or expense receipt.
 * - AWS S3 photos route through /api/delivery-photos/view
 * - Google Drive receipts route through /api/expense-receipts/view
 */
export function getPhotoDisplayUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl) return "";
  if (rawUrl.startsWith("/api/delivery-photos/view") || rawUrl.startsWith("/api/expense-receipts/view")) {
    return rawUrl;
  }

  if (rawUrl.includes("amazonaws.com") || rawUrl.startsWith("agencies/")) {
    return `/api/delivery-photos/view?url=${encodeURIComponent(rawUrl)}`;
  }

  if (isGoogleDriveUrl(rawUrl)) {
    return `/api/expense-receipts/view?url=${encodeURIComponent(rawUrl)}`;
  }

  return rawUrl;
}

/**
 * Returns a direct pre-signed download / full resolution URL for opening in a new tab.
 */
export function getPhotoFullResUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl) return "";
  if (rawUrl.includes("amazonaws.com") || rawUrl.startsWith("agencies/")) {
    return `/api/delivery-photos/view?url=${encodeURIComponent(rawUrl)}&presigned=1`;
  }
  if (isGoogleDriveUrl(rawUrl)) {
    return `/api/expense-receipts/view?url=${encodeURIComponent(rawUrl)}`;
  }
  return rawUrl;
}
