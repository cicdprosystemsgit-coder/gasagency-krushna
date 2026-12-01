"use server";

import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { buildExcelWorkbookBase64, type ExcelSheetSpec, type ExcelWorkbookCustomization } from "@/lib/excel-builder";

export interface AgencyHeaderMeta {
  name: string;
  subtitle: string;
}

async function resolveAgencyMeta(agencyId: string): Promise<AgencyHeaderMeta> {
  const agency = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: { name: true, city: true, state: true, phone: true, gstin: true },
  });
  if (!agency) return { name: "Gas Agency", subtitle: "" };
  const parts: string[] = [];
  if (agency.city || agency.state) {
    parts.push([agency.city, agency.state].filter(Boolean).join(", "));
  }
  if (agency.phone) parts.push(`Ph: ${agency.phone}`);
  if (agency.gstin) parts.push(`GSTIN: ${agency.gstin}`);
  return {
    name: agency.name,
    subtitle: parts.join(" | "),
  };
}

export async function getAgencyExportHeaderAction(): Promise<AgencyHeaderMeta> {
  const session = await getSession();
  if (!session?.agencyId) return { name: "Gas Agency", subtitle: "" };
  return resolveAgencyMeta(session.agencyId);
}

export async function generateExcelWorkbookAction(payload: {
  filename: string;
  sheets: ExcelSheetSpec[];
  customization?: ExcelWorkbookCustomization;
}): Promise<{ base64: string; filename: string } | { error: string }> {
  const session = await getSession();
  if (!session || !session.agencyId) {
    return { error: "Unauthorized" };
  }

  const meta = await resolveAgencyMeta(session.agencyId);
  return buildExcelWorkbookBase64({
    filename: payload.filename,
    agencyName: meta.name,
    agencySubtitle: meta.subtitle,
    sheets: payload.sheets,
    customization: payload.customization,
  });
}

