"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getAuthorizedSession } from "@/lib/server/guard";
import { checkUpload, MB } from "@/lib/server/uploads";
import { revalidatePath } from "next/cache";
import { firstError } from "@/lib/validation/common";
import { AgencyUpiSettingsSchema } from "@/lib/validation/upi";
import { AUDIT_ACTIONS, writeAuditLog } from "@/lib/audit";

export type ActionState = {
  success?: boolean;
  error?: string;
};

export async function updateAgencyBranding(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  try {
    const session = await getAuthorizedSession("branding", "update");
    if (!session || !session.agencyId || session.role !== "ADMIN") {
      return { error: "Unauthorized: Only administrators can update branding settings." };
    }

    const name = String(formData.get("name") ?? "");
    const themeColor = String(formData.get("themeColor") ?? "");
    const logoFile = formData.get("logo");
    const clearLogo = formData.get("clearLogo") === "true";

    if (!name || name.trim().length === 0) {
      return { error: "Agency name is required." };
    }
    if (name.trim().length > 120) {
      return { error: "Agency name must be 120 characters or less." };
    }

    if (!themeColor || !/^#[0-9A-F]{6}$/i.test(themeColor)) {
      return { error: "Invalid theme color format. Please specify a hex color." };
    }

    let logoBase64: string | null | undefined;

    if (clearLogo) {
      logoBase64 = null;
    } else if (logoFile instanceof File && logoFile.size > 0) {
      // Limit to 1MB
      if (logoFile.size > 1 * MB) {
        return { error: "Logo file size must be less than 1MB." };
      }

      // The data-URL MIME comes from the detected type of the re-encoded image,
      // never from the client (which could claim text/html or image/svg+xml).
      const checked = await checkUpload(Buffer.from(await logoFile.arrayBuffer()), {
        allow: ["image/jpeg", "image/png", "image/webp", "image/gif"],
        maxBytes: 1 * MB,
        imageFormat: "png", // keeps logo transparency
        maxPx: 512,
      });
      if (!checked.ok) return { error: "Logo must be a PNG, JPG, WebP or GIF image." };
      logoBase64 = `data:${checked.mime};base64,${checked.buffer.toString("base64")}`;
    }

    await prisma.agency.update({
      where: { id: session.agencyId },
      data: {
        name: name.trim(),
        themeColor,
        ...(logoBase64 !== undefined ? { logoBase64 } : {}),
      },
    });

    revalidatePath("/", "layout");
    return { success: true };
  } catch (error) {
    console.error("[updateAgencyBranding] Error updating branding:", error);
    return { error: "Failed to update branding settings." };
  }
}

export async function updateAgencyUpiSettings(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  try {
    const session = await getAuthorizedSession("branding", "update");
    if (!session || !session.agencyId || session.role !== "ADMIN") {
      return { error: "Unauthorized: Only administrators can update UPI settings." };
    }

    const parsed = AgencyUpiSettingsSchema.safeParse({
      upiId: formData.get("upiId"),
      upiMerchantName: formData.get("upiMerchantName"),
      upiQrEnabled: formData.get("upiQrEnabled") === "true",
    });
    if (!parsed.success) {
      return { error: firstError(parsed.error) };
    }

    const { upiId, upiMerchantName, upiQrEnabled } = parsed.data;
    if (upiQrEnabled && !upiId) {
      return { error: "Please enter a valid UPI ID before enabling Direct UPI QR payments." };
    }

    const before = await prisma.agency.findUnique({
      where: { id: session.agencyId },
      select: { upiId: true, upiMerchantName: true, upiQrEnabled: true },
    });

    await prisma.agency.update({
      where: { id: session.agencyId },
      data: {
        upiId,
        upiMerchantName,
        upiQrEnabled,
      },
    });

    await writeAuditLog({
      userId: session.userId,
      agencyId: session.agencyId,
      action: AUDIT_ACTIONS.UPDATE_UPI_POLICY,
      entityType: "Agency",
      entityId: session.agencyId,
      before: before ?? undefined,
      after: { upiId, upiMerchantName, upiQrEnabled },
    });

    revalidatePath("/admin/settings");
    revalidatePath("/delivery-boy");
    revalidatePath("/delivery-boy/my-deliveries");
    revalidatePath("/delivery-boy/upi-collect");
    return { success: true };
  } catch (error) {
    console.error("[updateAgencyUpiSettings] Error updating UPI settings:", error);
    return { error: "Failed to update UPI payment settings." };
  }
}
