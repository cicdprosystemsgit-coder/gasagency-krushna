/**
 * Google Drive Helper — Admin Personal Drive
 *
 * Uses admin's pre-generated OAuth2 refresh token.
 * No user login or OAuth consent flow required.
 * All employee docs are stored under: GasAgency-Docs / {EmployeeName} / file
 */

import { google } from "googleapis";
import { Readable } from "stream";

// ── Auth client (singleton-like, reused per request) ─────────────────────────

function createDriveClient() {
  const clientId     = process.env.GOOGLE_DRIVE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_DRIVE_REFRESH_TOKEN;

  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error(
      "Missing Google Drive env vars: GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, GOOGLE_DRIVE_REFRESH_TOKEN"
    );
  }

  const oauth2 = new google.auth.OAuth2(clientId, clientSecret);
  oauth2.setCredentials({ refresh_token: refreshToken });

  return google.drive({ version: "v3", auth: oauth2 });
}

// ── Folder helpers ────────────────────────────────────────────────────────────

const ROOT_FOLDER_NAME = "GasAgency-Employee-Docs";

async function getRootFolder(drive: ReturnType<typeof google.drive>): Promise<string> {
  const safeName = ROOT_FOLDER_NAME.replace(/'/g, "\\'");
  const res = await drive.files.list({
    q: `name='${safeName}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
    fields: "files(id)",
    spaces: "drive",
  });

  if (res.data.files && res.data.files.length > 0) {
    return res.data.files[0].id!;
  }

  // Create root folder
  const folder = await drive.files.create({
    requestBody: {
      name: ROOT_FOLDER_NAME,
      mimeType: "application/vnd.google-apps.folder",
    },
    fields: "id",
  });
  return folder.data.id!;
}

async function getEmployeeFolder(
  drive: ReturnType<typeof google.drive>,
  rootId: string,
  employeeId: string,
  employeeName: string
): Promise<string> {
  const folderName = `${employeeName} [${employeeId.slice(-6)}]`;
  const safeName = folderName.replace(/'/g, "\\'");

  const res = await drive.files.list({
    q: `name='${safeName}' and '${rootId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`,
    fields: "files(id)",
    spaces: "drive",
  });

  if (res.data.files && res.data.files.length > 0) {
    return res.data.files[0].id!;
  }

  const folder = await drive.files.create({
    requestBody: {
      name: folderName,
      mimeType: "application/vnd.google-apps.folder",
      parents: [rootId],
    },
    fields: "id",
  });
  return folder.data.id!;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Upload a file to admin's Google Drive under the employee's subfolder.
 * Returns fileId and a shareable view URL.
 */
export async function uploadToAdminDrive(params: {
  fileBuffer: Buffer;
  fileName: string;
  mimeType: string;
  employeeId: string;
  employeeName: string;
}): Promise<{ fileId: string; driveViewUrl: string }> {
  const drive = createDriveClient();

  const rootId = await getRootFolder(drive);
  const folderId = await getEmployeeFolder(drive, rootId, params.employeeId, params.employeeName);

  const res = await drive.files.create({
    requestBody: {
      name: params.fileName,
      parents: [folderId],
    },
    media: {
      mimeType: params.mimeType,
      body: Readable.from(params.fileBuffer),
    },
    fields: "id,webViewLink",
  });

  const fileId = res.data.id!;

  // Make file viewable by anyone with the link
  await drive.permissions.create({
    fileId,
    requestBody: { role: "reader", type: "anyone" },
  });

  return { fileId, driveViewUrl: res.data.webViewLink! };
}

/**
 * Ensure a subfolder path exists under `parentId` and return the leaf folder ID.
 */
async function ensureDriveFolderPath(
  drive: ReturnType<typeof google.drive>,
  parentId: string | null,
  segments: string[]
): Promise<string> {
  let currentParent = parentId;

  for (const segment of segments) {
    const safeName = segment.replace(/'/g, "\\'");
    const parentClause = currentParent ? `'${currentParent}' in parents and ` : `'root' in parents and `;
    const res = await drive.files.list({
      q: `name='${safeName}' and ${parentClause}mimeType='application/vnd.google-apps.folder' and trashed=false`,
      fields: "files(id)",
      spaces: "drive",
    });

    if (res.data.files && res.data.files.length > 0) {
      currentParent = res.data.files[0].id!;
    } else {
      const folder = await drive.files.create({
        requestBody: {
          name: segment,
          mimeType: "application/vnd.google-apps.folder",
          ...(currentParent ? { parents: [currentParent] } : {}),
        },
        fields: "id",
      });
      currentParent = folder.data.id!;
    }
  }

  return currentParent!;
}

/**
 * Upload an expense receipt (PDF or image) to Google Drive.
 * Folder path: {GOOGLE_DRIVE_BACKUP_FOLDER_ID or "GasAgency-Expense-Receipts"} / {agencyId} / {YYYY-MM}
 */
export async function uploadExpenseReceiptToDrive(params: {
  fileBuffer: Buffer;
  fileName: string;
  mimeType: string;
  agencyId: string;
  userId: string;
}): Promise<{ fileId: string; driveViewUrl: string }> {
  const drive = createDriveClient();
  const configuredParentId = process.env.GOOGLE_DRIVE_BACKUP_FOLDER_ID?.trim() || null;

  const now = new Date();
  const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const segments = configuredParentId
    ? ["expense-receipts", params.agencyId, yearMonth]
    : ["GasAgency-Expense-Receipts", params.agencyId, yearMonth];

  const folderId = await ensureDriveFolderPath(drive, configuredParentId, segments);
  const storedName = `${Date.now()}_${params.userId.slice(-6)}_${params.fileName}`;

  const res = await drive.files.create({
    requestBody: {
      name: storedName,
      parents: [folderId],
    },
    media: {
      mimeType: params.mimeType,
      body: Readable.from(params.fileBuffer),
    },
    fields: "id,webViewLink",
  });

  const fileId = res.data.id!;
  await drive.permissions
    .create({
      fileId,
      requestBody: { role: "reader", type: "anyone" },
    })
    .catch((err) => {
      console.warn("[google-drive] Could not set anyone-reader permission on receipt:", err);
    });

  const driveViewUrl = res.data.webViewLink || `https://drive.google.com/file/d/${fileId}/view`;
  return { fileId, driveViewUrl };
}

/**
 * Download a file's bytes and metadata from admin's Google Drive.
 */
export async function downloadFromAdminDrive(fileId: string): Promise<{
  buffer: Buffer;
  mimeType: string;
  name: string;
}> {
  const drive = createDriveClient();
  const [metaRes, mediaRes] = await Promise.all([
    drive.files.get({ fileId, fields: "name,mimeType" }),
    drive.files.get({ fileId, alt: "media" }, { responseType: "arraybuffer" }),
  ]);

  return {
    buffer: Buffer.from(mediaRes.data as ArrayBuffer),
    mimeType: metaRes.data.mimeType || "application/octet-stream",
    name: metaRes.data.name || "receipt",
  };
}

/**
 * Delete a file from admin's Google Drive.
 */
export async function deleteFromAdminDrive(fileId: string): Promise<void> {
  const drive = createDriveClient();
  try {
    await drive.files.delete({ fileId });
  } catch {
    // File may already be deleted from Drive — log and continue
    console.warn(`[google-drive] Could not delete file ${fileId} — it may already be removed.`);
  }
}

/**
 * Check if Drive credentials are configured in env.
 */
export function isDriveConfigured(): boolean {
  return !!(
    process.env.GOOGLE_DRIVE_CLIENT_ID &&
    process.env.GOOGLE_DRIVE_CLIENT_SECRET &&
    process.env.GOOGLE_DRIVE_REFRESH_TOKEN
  );
}
