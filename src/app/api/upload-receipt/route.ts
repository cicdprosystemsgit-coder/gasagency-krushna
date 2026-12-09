import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rateLimiter";
import { withRouteAuth } from "@/lib/server/guard";
import { uploadReceiptToCloudinary } from "@/lib/cloudinary";
import { isDriveConfigured, uploadExpenseReceiptToDrive } from "@/lib/google-drive";
import { checkUpload, MB, safeFileName } from "@/lib/server/uploads";

function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

export const POST = withRouteAuth(async (req, ctx) => {
  try {
    if (!await checkRateLimit(`upload-receipt:${ctx.userId}`, 60, 10 * 60_000)) {
      return NextResponse.json({ error: "Too many uploads. Please wait a few minutes." }, { status: 429 });
    }

    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "No receipt file provided" }, { status: 400 });
    }
    if (file.size > 10 * MB) {
      return NextResponse.json({ error: "File size exceeds 10MB limit." }, { status: 400 });
    }

    // Type is detected from the file's bytes (not the client MIME); images are re-encoded.
    const checked = await checkUpload(Buffer.from(await file.arrayBuffer()), {
      allow: ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"],
      maxBytes: 10 * MB,
    });
    if (!checked.ok) {
      return NextResponse.json(
        { error: "Invalid file type. Please upload JPEG, PNG, WEBP, GIF or PDF." },
        { status: 400 }
      );
    }

    const cleanName = safeFileName(file.name, checked.mime === "application/pdf" ? "receipt.pdf" : "receipt.jpg");
    const baseName = cleanName.replace(/\.[^.]*$/, "");

    // PDF receipts are always saved to Google Drive (and images fall back to Drive if Cloudinary is unconfigured).
    if (checked.mime === "application/pdf" || !isCloudinaryConfigured()) {
      if (!isDriveConfigured()) {
        const message =
          checked.mime === "application/pdf"
            ? "Google Drive is not configured for PDF receipt uploads."
            : "No receipt storage backend is configured.";
        return NextResponse.json({ error: message }, { status: 503 });
      }

      const ext = checked.mime === "application/pdf" ? ".pdf" : ".jpg";
      const fileName = cleanName.toLowerCase().endsWith(ext) ? cleanName : `${baseName}${ext}`;
      const driveRes = await uploadExpenseReceiptToDrive({
        fileBuffer: checked.buffer,
        fileName,
        mimeType: checked.mime,
        agencyId: ctx.agencyId ?? "default",
        userId: ctx.userId,
      });

      return NextResponse.json({
        success: true,
        url: driveRes.driveViewUrl,
        publicId: `gdrive:${driveRes.fileId}`,
        storageType: "GOOGLE_DRIVE",
        mimeType: checked.mime,
        fileName,
      });
    }

    const uploadRes = await uploadReceiptToCloudinary(checked.buffer, baseName);

    return NextResponse.json({
      success: true,
      url: uploadRes.url,
      publicId: uploadRes.publicId,
      storageType: "CLOUDINARY",
      mimeType: checked.mime,
      fileName: cleanName,
    });
  } catch (error) {
    console.error("Receipt upload error:", error);
    return NextResponse.json({ error: "Failed to upload receipt" }, { status: 500 });
  }
});
