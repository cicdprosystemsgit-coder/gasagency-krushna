import { NextRequest, NextResponse } from "next/server";
import { withRouteAuth } from "@/lib/server/guard";
import { getS3Client, DEFAULT_BUCKET, extractS3Key, extractS3Bucket, getPresignedS3Url } from "@/lib/s3-backup";
import { safeFileName } from "@/lib/server/uploads";
import {
  PRESIGNED_PHOTO_TTL_SECONDS,
  sanitizePhotoContentType,
  validateAgencyPhotoKey,
} from "@/lib/server/photo-view";
import { GetObjectCommand } from "@aws-sdk/client-s3";

function isTrustedCloudinaryUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === "https:" &&
      (parsed.hostname === "res.cloudinary.com" || parsed.hostname.endsWith(".cloudinary.com"))
    );
  } catch {
    return false;
  }
}

export const GET = withRouteAuth(
  async (req: NextRequest, ctx) => {
    try {
      const { searchParams } = new URL(req.url);
      const rawUrl = searchParams.get("url") || searchParams.get("key");
      const download = searchParams.get("download") === "1";
      const presigned = searchParams.get("presigned") === "1";

      if (!rawUrl || rawUrl.length > 1000) {
        return NextResponse.json({ error: "Missing or invalid photo url or key parameter" }, { status: 400 });
      }

      // Case 1: Trusted Cloudinary HTTPS URL only (never redirect to arbitrary hosts)
      if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) {
        if (isTrustedCloudinaryUrl(rawUrl)) {
          return NextResponse.redirect(rawUrl);
        }
        try {
          const parsed = new URL(rawUrl);
          if (parsed.protocol !== "https:" || !parsed.hostname.includes("amazonaws.com")) {
            return NextResponse.json({ error: "Unsupported photo URL host" }, { status: 400 });
          }
          // Reject S3 URLs targeting any bucket other than DEFAULT_BUCKET (V27)
          if (extractS3Bucket(rawUrl) !== DEFAULT_BUCKET) {
            return NextResponse.json({ error: "Forbidden: Invalid bucket" }, { status: 403 });
          }
        } catch {
          return NextResponse.json({ error: "Invalid photo URL" }, { status: 400 });
        }
      }

      // Always use DEFAULT_BUCKET — ignore any ?bucket= query override (V27)
      const s3Key = extractS3Key(rawUrl);
      const keyCheck = validateAgencyPhotoKey(s3Key, ctx.agencyId, ctx.role);
      if (!keyCheck.ok) {
        return NextResponse.json({ error: keyCheck.error }, { status: keyCheck.status });
      }

      // Case 2: Pre-signed direct S3 URL (5-minute TTL, always DEFAULT_BUCKET)
      if (presigned) {
        const signedUrl = await getPresignedS3Url(s3Key, PRESIGNED_PHOTO_TTL_SECONDS, DEFAULT_BUCKET);
        return NextResponse.redirect(signedUrl);
      }

      // Case 3: Stream image directly from S3 using server credentials
      const s3 = getS3Client();
      const s3Response = await s3.send(
        new GetObjectCommand({
          Bucket: DEFAULT_BUCKET,
          Key: s3Key,
        })
      );

      if (!s3Response.Body) {
        return NextResponse.json({ error: "Image body empty" }, { status: 404 });
      }

      const bytes = await s3Response.Body.transformToByteArray();
      const contentType = sanitizePhotoContentType(s3Response.ContentType);
      const filename = safeFileName(s3Key.split("/").pop(), "delivery-proof.jpg");

      return new Response(Buffer.from(bytes), {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, max-age=300",
          "Content-Disposition": download ? `attachment; filename="${filename}"` : `inline; filename="${filename}"`,
        },
      });
    } catch (err: unknown) {
      console.error("[Photo View Proxy Error]:", err);
      return NextResponse.json({ error: "Failed to load image" }, { status: 500 });
    }
  },
  { allowSystemAdmin: true }
);
