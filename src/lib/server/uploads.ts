import "server-only";

/**
 * Server-side upload validation (Phase 2, V11 of docs/SECURITY_HARDENING_PLAN.md).
 *
 * Never trust the client's `file.type` or file name: the type is detected from
 * the file's magic bytes, images are decoded and RE-ENCODED with sharp (strips
 * EXIF/GPS metadata and any embedded payload, normalises orientation), and the
 * stored MIME type is the detected one.
 */

import sharp from "sharp";

export const MB = 1024 * 1024;

export type DetectedType = "image/jpeg" | "image/png" | "image/webp" | "image/gif" | "image/heic" | "application/pdf";

/** Detects the real file type from magic bytes. Returns null for anything else. */
export function sniffFileType(buf: Buffer): DetectedType | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.subarray(0, 4).toString("ascii") === "GIF8") return "image/gif";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buf.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  if (buf.subarray(4, 8).toString("ascii") === "ftyp" && /^(heic|heix|hevc|heim|heis|mif1|msf1|heif)$/.test(buf.subarray(8, 12).toString("ascii"))) {
    return "image/heic";
  }
  return null;
}

export type UploadCheck =
  | { ok: true; buffer: Buffer; mime: DetectedType }
  | { ok: false; error: string };

/**
 * Validates an uploaded buffer.
 * - `allow`: detected types accepted (magic bytes, not the client MIME).
 * - Images (except when `reencode: false`) are decoded and re-encoded; a file
 *   that sharp cannot decode is rejected.
 */
export async function checkUpload(
  input: Buffer,
  opts: {
    allow: readonly DetectedType[];
    maxBytes: number;
    /** Re-encode images to this format (default "jpeg"). */
    imageFormat?: "jpeg" | "png" | "webp";
    /** Longest side after re-encoding (default 2400 px). */
    maxPx?: number;
    reencode?: boolean;
  }
): Promise<UploadCheck> {
  if (!input.length) return { ok: false, error: "The file is empty." };
  if (input.length > opts.maxBytes) {
    return { ok: false, error: `File is too large. Maximum size is ${Math.round(opts.maxBytes / MB)} MB.` };
  }

  const detected = sniffFileType(input);
  if (!detected || !opts.allow.includes(detected)) {
    return { ok: false, error: "Unsupported or corrupted file. Please upload a valid file of an allowed type." };
  }

  if (detected === "application/pdf" || opts.reencode === false) {
    return { ok: true, buffer: input, mime: detected };
  }

  try {
    const fmt = opts.imageFormat ?? "jpeg";
    const maxPx = opts.maxPx ?? 2400;
    // limitInputPixels guards against decompression bombs (≈ 50 MP).
    let img = sharp(input, { limitInputPixels: 50_000_000, failOn: "error" })
      .rotate() // apply EXIF orientation before metadata is stripped
      .resize({ width: maxPx, height: maxPx, fit: "inside", withoutEnlargement: true });
    img = fmt === "png" ? img.png() : fmt === "webp" ? img.webp({ quality: 85 }) : img.jpeg({ quality: 88 });
    const buffer = await img.toBuffer(); // sharp drops metadata unless withMetadata() is called
    const mime: DetectedType = fmt === "png" ? "image/png" : fmt === "webp" ? "image/webp" : "image/jpeg";
    return { ok: true, buffer, mime };
  } catch {
    return { ok: false, error: "The image could not be read. Please upload a valid image." };
  }
}

/** Keeps a user-supplied file name safe for display/storage. */
export function safeFileName(name: string | null | undefined, fallback = "file"): string {
  const base = (name ?? "").split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/[^\w.\- ()]/g, "_").replace(/^\.+/, "").slice(0, 120).trim();
  return cleaned || fallback;
}
