import { NextRequest, NextResponse } from "next/server";
import { withRouteAuth } from "@/lib/server/guard";
import { downloadFromAdminDrive } from "@/lib/google-drive";
import { safeFileName } from "@/lib/server/uploads";

const SAFE_RECEIPT_MIMES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

function extractDriveFileId(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith("gdrive:")) {
    const id = trimmed.slice("gdrive:".length);
    return /^[A-Za-z0-9_-]{10,120}$/.test(id) ? id : null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname !== "drive.google.com" && parsed.hostname !== "docs.google.com") {
      return null;
    }
    const pathMatch = parsed.pathname.match(/\/(?:file\/)?d\/([A-Za-z0-9_-]{10,120})/);
    if (pathMatch) return pathMatch[1];
    const queryId = parsed.searchParams.get("id");
    if (queryId && /^[A-Za-z0-9_-]{10,120}$/.test(queryId)) return queryId;
    return null;
  } catch {
    return /^[A-Za-z0-9_-]{10,120}$/.test(trimmed) ? trimmed : null;
  }
}

export const GET = withRouteAuth(
  async (req: NextRequest, ctx) => {
    try {
      const { searchParams } = new URL(req.url);
      const rawUrl = searchParams.get("url") || searchParams.get("fileId");
      const download = searchParams.get("download") === "1";

      if (!rawUrl || rawUrl.length > 1000) {
        return NextResponse.json({ error: "Missing or invalid receipt reference" }, { status: 400 });
      }

      const fileId = extractDriveFileId(rawUrl);
      if (!fileId) {
        return NextResponse.json({ error: "Invalid Google Drive receipt id" }, { status: 400 });
      }

      // Verify the Drive file belongs to an expense in the caller's agency (and own claim for non-reviewers).
      const isReviewer = ["SYSTEM_ADMIN", "ADMIN", "MANAGER"].includes(ctx.role);
      const record = await ctx.db.employeeExpense.findFirst({
        where: {
          ...(ctx.role === "SYSTEM_ADMIN" ? {} : { agencyId: ctx.agencyId ?? "__none__" }),
          ...(isReviewer ? {} : { submittedById: ctx.userId }),
          OR: [
            { receiptPublicId: `gdrive:${fileId}` },
            { receiptUrl: { contains: fileId } },
          ],
        },
        select: { id: true },
      });

      if (!record) {
        return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
      }

      const file = await downloadFromAdminDrive(fileId);
      const contentType = SAFE_RECEIPT_MIMES.has(file.mimeType)
        ? file.mimeType
        : "application/octet-stream";
      const fileName = safeFileName(file.name, contentType === "application/pdf" ? "receipt.pdf" : "receipt.jpg");

      return new Response(new Uint8Array(file.buffer), {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, max-age=300",
          "Content-Disposition": download
            ? `attachment; filename="${fileName}"`
            : `inline; filename="${fileName}"`,
        },
      });
    } catch (err) {
      console.error("[Expense Receipt View Error]:", err);
      return NextResponse.json({ error: "Failed to load receipt from Google Drive" }, { status: 500 });
    }
  },
  { allowSystemAdmin: true }
);

