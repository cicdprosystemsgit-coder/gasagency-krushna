import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

export const dynamic = "force-dynamic";

const EXPORT_DIR = path.join(os.tmpdir(), "gasagency-exports");
const TTL_MS = 5 * 60 * 1000; // 5 minutes

interface ExportMeta {
  filename: string;
  mime: string;
  userId: string;
  expiresAt: number;
}

function getSigningSecret(): string {
  return process.env.JWT_PRIVATE_KEY_BASE64 || process.env.DATABASE_URL || "gasagency-export-secret";
}

function signToken(token: string, expiresAt: number): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(`${token}.${expiresAt}`)
    .digest("hex")
    .slice(0, 32);
}

function sanitizeFilename(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._\- ()]/g, "_").trim() || "document";
}

async function cleanupExpiredExports() {
  try {
    const entries = await fs.readdir(EXPORT_DIR);
    const now = Date.now();
    await Promise.all(
      entries
        .filter((f) => f.endsWith(".json"))
        .map(async (metaFile) => {
          try {
            const raw = await fs.readFile(path.join(EXPORT_DIR, metaFile), "utf8");
            const meta = JSON.parse(raw) as ExportMeta;
            if (!meta.expiresAt || meta.expiresAt < now) {
              const id = metaFile.replace(/\.json$/, "");
              await fs.rm(path.join(EXPORT_DIR, `${id}.json`), { force: true });
              await fs.rm(path.join(EXPORT_DIR, `${id}.bin`), { force: true });
            }
          } catch {
            // ignore corrupted temp files
          }
        })
    );
  } catch {
    // directory may not exist yet
  }
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const base64 = typeof body.base64 === "string" ? body.base64 : "";
    const filename = sanitizeFilename(typeof body.filename === "string" ? body.filename : "export.pdf");
    const mime =
      typeof body.mime === "string" && body.mime
        ? body.mime
        : "application/octet-stream";

    if (!base64) {
      return NextResponse.json({ error: "Missing file content" }, { status: 400 });
    }

    const buffer = Buffer.from(base64, "base64");
    if (buffer.length > 30 * 1024 * 1024) {
      return NextResponse.json({ error: "File exceeds 30MB limit" }, { status: 413 });
    }

    await fs.mkdir(EXPORT_DIR, { recursive: true });
    void cleanupExpiredExports();

    const token = crypto.randomBytes(20).toString("hex");
    const expiresAt = Date.now() + TTL_MS;
    const sig = signToken(token, expiresAt);

    const meta: ExportMeta = {
      filename,
      mime,
      userId: session.userId,
      expiresAt,
    };

    await Promise.all([
      fs.writeFile(path.join(EXPORT_DIR, `${token}.bin`), buffer),
      fs.writeFile(path.join(EXPORT_DIR, `${token}.json`), JSON.stringify(meta), "utf8"),
    ]);

    const url = `/api/exports/file?token=${token}&sig=${sig}`;
    return NextResponse.json({ token, url, filename, size: buffer.length });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to prepare export file" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const sig = req.nextUrl.searchParams.get("sig") ?? "";

  if (!/^[0-9a-f]{40}$/i.test(token)) {
    return NextResponse.json({ error: "Invalid export token" }, { status: 400 });
  }

  try {
    const metaRaw = await fs.readFile(path.join(EXPORT_DIR, `${token}.json`), "utf8");
    const meta = JSON.parse(metaRaw) as ExportMeta;

    if (!meta.expiresAt || meta.expiresAt < Date.now()) {
      await fs.rm(path.join(EXPORT_DIR, `${token}.json`), { force: true });
      await fs.rm(path.join(EXPORT_DIR, `${token}.bin`), { force: true });
      return NextResponse.json({ error: "Download link expired" }, { status: 410 });
    }

    const expectedSig = signToken(token, meta.expiresAt);
    const sigValid =
      sig.length === expectedSig.length &&
      crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig));

    const session = await getSession();
    const sessionValid = Boolean(session && session.userId === meta.userId);

    if (!sigValid && !sessionValid) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const buffer = await fs.readFile(path.join(EXPORT_DIR, `${token}.bin`));
    const safeFilename = sanitizeFilename(meta.filename);

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": meta.mime,
        "Content-Disposition": `attachment; filename="${safeFilename}"; filename*=UTF-8''${encodeURIComponent(safeFilename)}`,
        "Content-Length": String(buffer.length),
        "Cache-Control": "no-store, private",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Export file not found or expired" }, { status: 404 });
  }
}

