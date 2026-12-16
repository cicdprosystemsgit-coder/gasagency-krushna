import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { BrandingConfigForm } from "./BrandingConfigForm";
import { Palette } from "lucide-react";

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
    },
  });

  if (!agency) {
    return (
      <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
        Agency data not found. Please contact support.
      </div>
    );
  }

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
              Customize portal visuals and default branding parameters.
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
    </div>
  );
}
