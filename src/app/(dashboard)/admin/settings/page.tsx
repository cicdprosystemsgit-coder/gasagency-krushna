import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { BrandingConfigForm } from "./BrandingConfigForm";
import { UpiSettingsForm } from "./UpiSettingsForm";
import { Palette } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await getSession();

  if (!session || !session.agencyId || session.role !== "ADMIN") {
    redirect("/login");
  }

  const agency = await prisma.agency.findUnique({
    where: { id: session.agencyId },
    select: {
      name: true,
      slug: true,
      themeColor: true,
      logoBase64: true,
      upiId: true,
      upiMerchantName: true,
      upiQrEnabled: true,
      upiFallbackToDefault: true,
    },
  });

  if (!agency) {
    return (
      <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
        Agency data not found. Please contact support.
      </div>
    );
  }

  let [upiAccounts, personalAccounts, deliveryBoys] = await Promise.all([
    prisma.agencyUpiAccount.findMany({
      where: { agencyId: session.agencyId },
      include: {
        linkedPersonalAccount: { select: { id: true, name: true, bankName: true } },
        assignments: { select: { userId: true } },
      },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    }),
    prisma.personalAccount.findMany({
      where: { agencyId: session.agencyId, isActive: true },
      orderBy: [{ isAgencyAccount: "desc" }, { name: "asc" }],
      select: { id: true, name: true, bankName: true, isAgencyAccount: true },
    }),
    prisma.user.findMany({
      where: { agencyId: session.agencyId, role: "DELIVERY_BOY", isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        phone: true,
        upiAssignments: { select: { upiAccountId: true, isPrimary: true } },
      },
    }),
  ]);

  // Seamless legacy backfill if agency already had single upiId before migration backfill
  if (upiAccounts.length === 0 && agency.upiId) {
    const promoted = await prisma.agencyUpiAccount.create({
      data: {
        agencyId: session.agencyId,
        label: agency.upiMerchantName || agency.name || "Primary Agency UPI",
        upiId: agency.upiId.trim().toLowerCase(),
        merchantName: (agency.upiMerchantName || agency.name || "Gas Agency").trim(),
        provider: "UPI",
        isDefault: true,
        isActive: true,
      },
      include: {
        linkedPersonalAccount: { select: { id: true, name: true, bankName: true } },
        assignments: { select: { userId: true } },
      },
    });
    upiAccounts = [promoted];
  }

  const serializedAccounts = upiAccounts.map((a) => ({
    id: a.id,
    label: a.label,
    upiId: a.upiId,
    merchantName: a.merchantName,
    provider: a.provider,
    linkedPersonalAccountId: a.linkedPersonalAccountId,
    linkedPersonalAccount: a.linkedPersonalAccount,
    isDefault: a.isDefault,
    isActive: a.isActive,
    notes: a.notes,
    assignedDriverIds: a.assignments.map((x) => x.userId),
  }));

  const serializedDrivers = deliveryBoys.map((d) => ({
    id: d.id,
    name: d.name,
    phone: d.phone,
    assignedAccountIds: d.upiAssignments.map((a) => a.upiAccountId),
    primaryAccountId: d.upiAssignments.find((a) => a.isPrimary)?.upiAccountId ?? null,
  }));

  return (
    <div className="max-w-[1600px] mx-auto space-y-5">
      {/* Page Header */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-3.5 sm:px-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-md bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center text-blue-600 dark:text-blue-400 border border-blue-200/70 dark:border-blue-800/50 shrink-0">
            <Palette className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-slate-900 dark:text-white tracking-tight">System Settings</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Customize portal visuals, branding, and multi-UPI merchant payment accounts.
            </p>
          </div>
        </div>
      </div>

      {/* Form Content */}
      <BrandingConfigForm
        initialName={agency.name}
        initialSlug={agency.slug}
        initialThemeColor={agency.themeColor}
        initialLogoBase64={agency.logoBase64}
      />

      {/* Multi-UPI & Merchant Accounts Manager */}
      <UpiSettingsForm
        agencyName={agency.name}
        initialEnabled={agency.upiQrEnabled}
        initialFallbackToDefault={agency.upiFallbackToDefault}
        initialUpiAccounts={serializedAccounts}
        personalAccounts={personalAccounts}
        deliveryBoys={serializedDrivers}
      />
    </div>
  );
}
