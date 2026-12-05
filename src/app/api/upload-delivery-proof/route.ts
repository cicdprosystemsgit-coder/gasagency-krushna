/**
 * src/app/api/upload-delivery-proof/route.ts
 * Receives a delivery proof photo, burns IST watermark, uploads to Cloudinary.
 * Returns the Cloudinary URL.
 *
 * POST /api/upload-delivery-proof
 * FormData fields:
 *   file      — image file (JPEG/PNG/HEIC) ≤ 5 MB
 *   agencyId  — agency tenant ID
 *   deliveryId — delivery record ID (or "pending" before form submit)
 *   type      — "payment_receipt" | "customer_card" | "additional"
 */

import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rateLimiter";
import { withRouteAuth, toSession } from "@/lib/server/guard";
import { burnWatermark } from "@/lib/watermark";
import { uploadDeliveryProof, type ProofPhotoType } from "@/lib/cloudinary";
import { prisma } from "@/lib/prisma";
import { checkUpload, MB } from "@/lib/server/uploads";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_FILE_SIZE_BYTES = 20 * MB; // raw phone-camera photos; re-encoded to ≤2400px below
const PROOF_TYPES: readonly ProofPhotoType[] = ["payment_receipt", "customer_card", "additional"];

// 1 ── Auth (web cookie session or mobile Bearer token) is enforced by withRouteAuth.
export const POST = withRouteAuth(async (req: NextRequest, ctx) => {
  const session = toSession(ctx);
  if (!await checkRateLimit(`upload-proof:${session.userId}`, 200, 10 * 60_000)) {
    return NextResponse.json({ error: "Too many uploads. Please wait a few minutes." }, { status: 429 });
  }

  // 2 ── Parse multipart form
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Invalid form data" }, { status: 400 });
  }

  const file = formData.get("file");
  const deliveryId = String(formData.get("deliveryId") || "pending");
  const type = String(formData.get("type") || "payment_receipt");

  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }
  if (!PROOF_TYPES.includes(type as ProofPhotoType)) {
    return NextResponse.json({ error: "Invalid photo type" }, { status: 400 });
  }

  // 3 ── Validate file size
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return NextResponse.json(
      { error: `File too large. Maximum allowed size is ${MAX_FILE_SIZE_BYTES / MB} MB. Got ${(file.size / MB).toFixed(1)} MB.` },
      { status: 413 }
    );
  }

  // 4/5 ── Validate the real type from the file bytes (client MIME / extension are not trusted)
  //        and re-encode (strips metadata and any embedded payload).
  const checked = await checkUpload(Buffer.from(await file.arrayBuffer()), {
    allow: ["image/jpeg", "image/png", "image/webp", "image/heic"],
    maxBytes: MAX_FILE_SIZE_BYTES,
    maxPx: 2400,
  });
  if (!checked.ok) {
    return NextResponse.json({ error: "Unsupported file type. Please use a JPEG, PNG, or WEBP image." }, { status: 415 });
  }
  const inputBuffer = checked.buffer;

  // 6 ── Agency name & delivery boy name for the Geo-tag watermark. The name always comes
  //      from the logged-in user (the stamp is proof of who delivered; never client-supplied).
  let agencyName = "Gas Agency";
  let deliveryBoyName = "";
  try {
    const [agency, user] = await Promise.all([
      prisma.agency.findUnique({
        where: { id: session.agencyId },
        select: { name: true },
      }),
      prisma.user.findUnique({
        where: { id: session.userId },
        select: { name: true },
      }),
    ]);
    if (agency?.name) agencyName = agency.name;
    if (user?.name) deliveryBoyName = user.name;
  } catch {
    // Non-fatal — use fallback names
  }

  // Parse GPS & Customer details for Geo-tag
  const latRaw = formData.get("lat");
  const lngRaw = formData.get("lng");
  const accuracyRaw = formData.get("accuracy");
  const customerId = String(formData.get("customerId") || "").slice(0, 60);
  const customerName = String(formData.get("customerName") || "").slice(0, 120);

  const lat = latRaw && !isNaN(Number(latRaw)) ? Number(latRaw) : null;
  const lng = lngRaw && !isNaN(Number(lngRaw)) ? Number(lngRaw) : null;
  const accuracy = accuracyRaw && !isNaN(Number(accuracyRaw)) ? Number(accuracyRaw) : null;

  // 7 ── Burn Geo-tag structure watermark
  let watermarkedBuffer: Buffer;
  try {
    watermarkedBuffer = await burnWatermark(inputBuffer, {
      agencyName,
      deliveryBoyName: deliveryBoyName || "Delivery Agent",
      customerName: customerName || "Customer",
      customerId: customerId || "N/A",
      lat,
      lng,
      accuracy,
    });
  } catch (err) {
    console.error("[upload-delivery-proof] Watermark error:", err);
    return NextResponse.json({ error: "Failed to process image" }, { status: 500 });
  }

  // 8 ── Upload to Cloudinary
  try {
    const { url } = await uploadDeliveryProof(watermarkedBuffer, {
      agencyId: session.agencyId,
      deliveryId,
      type: type as ProofPhotoType,
      agencyName,
    });

    return NextResponse.json({ url }, { status: 200 });
  } catch (err) {
    console.error("[upload-delivery-proof] Cloudinary upload error:", err);
    return NextResponse.json({ error: "Failed to upload image" }, { status: 500 });
  }
}, { allowBearer: true });
