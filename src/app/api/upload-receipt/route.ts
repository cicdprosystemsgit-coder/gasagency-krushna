import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rateLimiter";
import { withRouteAuth } from "@/lib/server/guard";
import { uploadReceiptToCloudinary } from "@/lib/cloudinary";
import { checkUpload, MB, safeFileName } from "@/lib/server/uploads";

export const POST = withRouteAuth(async (req, ctx) => {
  try {
    if (!await checkRateLimit(`upload-receipt:${ctx.userId}`, 60, 10 * 60_000)) {
      return NextResponse.json({ error: "Too many uploads. Please wait a few minutes." }, { status: 429 });
    }

    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "No image file provided" }, { status: 400 });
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
      return NextResponse.json({ error: "Invalid file type. Please upload JPEG, PNG, WEBP, GIF or PDF." }, { status: 400 });
    }

    const baseName = safeFileName(file.name, "receipt").replace(/\.[^.]*$/, "");
    const uploadRes = await uploadReceiptToCloudinary(checked.buffer, baseName);

    return NextResponse.json({
      success: true,
      url: uploadRes.url,
      publicId: uploadRes.publicId,
    });
  } catch (error) {
    console.error("Cloudinary upload error:", error);
    return NextResponse.json({ error: "Failed to upload receipt" }, { status: 500 });
  }
});
