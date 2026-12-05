"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getAuthorizedSession, assertOwned } from "@/lib/server/guard";
import { revalidatePath } from "next/cache";
import { uploadToAdminDrive, deleteFromAdminDrive, isDriveConfigured } from "@/lib/google-drive";
import { checkUpload, MB, safeFileName, sniffFileType } from "@/lib/server/uploads";

const DOC_ENTITY_TYPES = ["USER", "VEHICLE", "AGENCY"] as const;

// ── Upload document (auto-selects Drive or Base64 fallback) ──────────────────
export async function uploadDocument(data: {
  entityType: string;
  entityId: string;
  docType: string;
  fileName: string;
  fileBase64: string;       // always sent from client; used as fallback if Drive unavailable
  mimeType: string;
  expiryDate?: string;
  employeeName?: string;    // required for Drive folder naming
}) {
  const session = await getAuthorizedSession("documents", "create");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  if (typeof data?.fileBase64 !== "string" || data.fileBase64.length < 10) return { error: "Invalid file data" };
  if (typeof data.fileName !== "string" || !data.fileName.trim()) return { error: "File name is required" };

  // 10MB limit
  const approxSizeKB = Math.round((data.fileBase64.length * 3) / 4 / 1024);
  if (approxSizeKB > 10240) return { error: "File size must be under 10 MB" };

  // Entity + doc type: whitelisted, and the referenced record must belong to this agency.
  if (!DOC_ENTITY_TYPES.includes(data.entityType as (typeof DOC_ENTITY_TYPES)[number])) {
    return { error: "Invalid document owner type" };
  }
  if (typeof data.docType !== "string" || !/^[A-Z0-9_]{1,40}$/.test(data.docType)) {
    return { error: "Invalid document type" };
  }
  if (data.entityType === "USER" && !(await assertOwned(session, "user", data.entityId))) {
    return { error: "Employee not found" };
  }
  if (data.entityType === "VEHICLE" && !(await assertOwned(session, "deliveryVehicle", data.entityId))) {
    return { error: "Vehicle not found" };
  }
  const entityId = data.entityType === "AGENCY" ? "agency" : data.entityId;
  let expiryDate: Date | null = null;
  if (data.expiryDate) {
    expiryDate = new Date(data.expiryDate);
    if (Number.isNaN(expiryDate.getTime())) return { error: "Invalid expiry date" };
  }

  // Real type from the bytes: only PDF / JPEG / PNG. The client's mimeType is ignored —
  // documents are later opened as data:/blob: URLs, so a spoofed text/html would be stored XSS.
  const raw = Buffer.from(data.fileBase64, "base64");
  const sniffed = sniffFileType(raw);
  const checked = await checkUpload(raw, {
    allow: ["application/pdf", "image/jpeg", "image/png"],
    maxBytes: 10 * MB,
    imageFormat: sniffed === "image/png" ? "png" : "jpeg",
    maxPx: 3000,
  });
  if (!checked.ok) return { error: "Only PDF, JPG and PNG files are allowed." };
  const mimeType = checked.mime;
  const fileName = safeFileName(data.fileName, "document");

  let storageType = "LOCAL";
  let driveFileId: string | undefined;
  let driveViewUrl: string | undefined;
  let storedBase64: string | undefined = checked.buffer.toString("base64");

  // ── Try Google Drive first ───────────────────────────────────────────────
  if (isDriveConfigured() && data.entityType === "USER" && entityId) {
    try {
      const fileBuffer = checked.buffer;
      const employeeName = String(data.employeeName ?? entityId).slice(0, 100);
      const result = await uploadToAdminDrive({
        fileBuffer,
        fileName: `${data.docType}_${fileName}`,
        mimeType,
        employeeId: entityId,
        employeeName,
      });
      driveFileId  = result.fileId;
      driveViewUrl = result.driveViewUrl;
      storageType  = "GOOGLE_DRIVE";
      storedBase64 = undefined; // don't waste DB space when Drive is used
    } catch (err) {
      console.error("[uploadDocument] Drive upload failed, falling back to DB:", err);
      // Fallback to Base64 in DB
    }
  }

  const doc = await prisma.document.create({
    data: {
      agencyId:    session.agencyId,
      entityType:  data.entityType,
      entityId,
      docType:     data.docType,
      fileName,
      fileBase64:  storedBase64 ?? null,
      mimeType,
      expiryDate,
      uploadedById: session.userId,
      storageType,
      driveFileId:  driveFileId  ?? null,
      driveViewUrl: driveViewUrl ?? null,
    },
  });

  revalidatePath("/admin/documents");
  revalidatePath("/admin/staff-management");
  return { doc, storageType, driveViewUrl };
}

// ── Get documents for an entity ───────────────────────────────────────────────
export async function getDocuments(entityType?: string, entityId?: string) {
  const session = await getAuthorizedSession("documents", "read");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { docs: [] };
  }

  const docs = await prisma.document.findMany({
    where: {
      agencyId: session.agencyId,
      ...(entityType ? { entityType } : {}),
      ...(entityId ? { entityId } : {}),
    },
    include: { uploadedBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });

  return {
    docs: docs.map(({ fileBase64: _fb, ...rest }) => rest),
  };
}

// ── Get single document (with base64 for download — LOCAL only) ───────────────
export async function getDocumentForDownload(id: string) {
  const session = await getAuthorizedSession("documents", "read");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const doc = await prisma.document.findFirst({
    where: { id, agencyId: session.agencyId },
  });

  if (!doc) return { error: "Document not found" };

  // For Drive documents — return the view URL instead
  if (doc.storageType === "GOOGLE_DRIVE" && doc.driveViewUrl) {
    return { doc: { ...doc, isDrive: true } };
  }

  // Older rows stored the client-supplied MIME type; never hand an active type
  // (text/html, image/svg+xml, …) back to a data:/blob: URL.
  const SAFE_MIMES = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"];
  return { doc: { ...doc, mimeType: SAFE_MIMES.includes(doc.mimeType) ? doc.mimeType : "application/octet-stream" } };
}

// ── Delete document ───────────────────────────────────────────────────────────
export async function deleteDocument(id: string) {
  const session = await getAuthorizedSession("documents", "delete");
  if (!session || session.role !== "ADMIN" || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const doc = await prisma.document.findFirst({
    where: { id, agencyId: session.agencyId },
  });
  if (!doc) return { error: "Document not found" };

  // If stored in Drive, delete from there too
  if (doc.storageType === "GOOGLE_DRIVE" && doc.driveFileId) {
    await deleteFromAdminDrive(doc.driveFileId);
  }

  await prisma.document.delete({ where: { id } });

  revalidatePath("/admin/documents");
  revalidatePath("/admin/staff-management");
  return { success: true };
}

// ── Get expiring documents (next 30 days) ────────────────────────────────────
export async function getExpiringDocuments() {
  const session = await getAuthorizedSession("documents", "read");
  if (!session || !session.agencyId) return { docs: [] };

  const now = new Date();
  const in30Days = new Date();
  in30Days.setDate(in30Days.getDate() + 30);

  const docs = await prisma.document.findMany({
    where: {
      agencyId: session.agencyId,
      expiryDate: { gte: now, lte: in30Days },
    },
    include: { uploadedBy: { select: { name: true } } },
    orderBy: { expiryDate: "asc" },
  });

  return { docs: docs.map(({ fileBase64: _fb, ...rest }) => rest) };
}

// ── Get employee documents (for staff management view) ───────────────────────
export async function getEmployeeDocuments(employeeId: string) {
  const session = await getAuthorizedSession("documents", "read");
  if (!session || !["ADMIN", "MANAGER"].includes(session.role) || !session.agencyId) {
    return { docs: [] };
  }

  const docs = await prisma.document.findMany({
    where: { agencyId: session.agencyId, entityType: "USER", entityId: employeeId },
    include: { uploadedBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });

  return {
    docs: docs.map(({ fileBase64: _fb, ...rest }) => rest),
  };
}
