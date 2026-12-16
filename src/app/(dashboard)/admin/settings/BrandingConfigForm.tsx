"use client";

import { useActionState, useState } from "react";
import { updateAgencyBranding } from "@/app/actions/agency-settings";
import { Flame, Upload, X, Check, Eye } from "lucide-react";

interface BrandingConfigFormProps {
  initialName: string;
  initialSlug: string | null;
  initialThemeColor: string;
  initialLogoBase64: string | null;
}

const PRESET_COLORS = [
  { name: "Royal Blue (Default)", hex: "#2563eb" },
  { name: "Emerald Green", hex: "#10b981" },
  { name: "Warm Amber", hex: "#f59e0b" },
  { name: "Crimson Red", hex: "#ef4444" },
  { name: "Indigo Purple", hex: "#6366f1" },
  { name: "Slate Dark", hex: "#334155" },
];

export function BrandingConfigForm({
  initialName,
  initialSlug,
  initialThemeColor,
  initialLogoBase64,
}: BrandingConfigFormProps) {
  const [formState, actionFn, isPending] = useActionState(updateAgencyBranding, {});
  const [name, setName] = useState(initialName);
  const [themeColor, setThemeColor] = useState(initialThemeColor);
  const [logoPreview, setLogoPreview] = useState<string | null>(initialLogoBase64);
  const [clearLogo, setClearLogo] = useState(false);

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 1 * 1024 * 1024) {
        alert("File size must be under 1MB");
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        setLogoPreview(reader.result as string);
        setClearLogo(false);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleClearLogo = () => {
    setLogoPreview(null);
    setClearLogo(true);
    // Reset file input value
    const fileInput = document.getElementById("logo-upload") as HTMLInputElement;
    if (fileInput) fileInput.value = "";
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      {/* ── Settings Form Panel ─────────────────────────────────── */}
      <div className="xl:col-span-7 bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">Custom Branding Settings</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
          Tailor the interface to match your corporate identity. Changes will apply to all employees.
        </p>

        {formState.error && (
          <div className="p-3 mb-4 text-xs bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 rounded-md">
            {formState.error}
          </div>
        )}

        {formState.success && (
          <div className="p-3 mb-4 text-xs bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 rounded-md">
            Branding settings updated successfully! Please refresh or navigate to see all changes.
          </div>
        )}

        <form action={actionFn} className="space-y-5">
          <input type="hidden" name="clearLogo" value={clearLogo ? "true" : "false"} />

          {/* Agency Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Agency Name</label>
            <input
              type="text"
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
              placeholder="e.g. Sharma Gas Agency"
              required
            />
          </div>

          {/* Subdomain (Read Only) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Workspace Subdomain</label>
            <div className="flex rounded-md">
              <span className="inline-flex items-center px-3 rounded-l-md border border-r-0 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-xs font-mono select-none">
                {initialSlug || "default"}.localhost:3000
              </span>
              <input
                type="text"
                disabled
                className="w-full px-3 py-2 rounded-r-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-slate-400 dark:text-slate-500 cursor-not-allowed font-medium text-xs"
                value="Active Subdomain"
              />
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1.5">
              Workspace subdomains are established during tenant registration and cannot be modified.
            </p>
          </div>

          {/* Brand Theme Color */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Brand Theme Color</label>
            <div className="flex items-center gap-3 mb-3.5">
              <input
                type="color"
                name="themeColor"
                value={themeColor}
                onChange={(e) => setThemeColor(e.target.value)}
                className="w-10 h-10 border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer p-0 bg-transparent shrink-0"
              />
              <input
                type="text"
                value={themeColor.toUpperCase()}
                onChange={(e) => setThemeColor(e.target.value)}
                maxLength={7}
                className="w-28 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-center font-mono text-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
                placeholder="#000000"
              />
            </div>

            {/* Presets */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {PRESET_COLORS.map((preset) => {
                const isActive = themeColor.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => setThemeColor(preset.hex)}
                    className={`flex items-center gap-2 p-2 border rounded-md text-left text-xs transition-all cursor-pointer ${
                      isActive
                        ? "border-slate-900 dark:border-slate-200 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold"
                        : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/10 dark:border-white/20"
                      style={{ backgroundColor: preset.hex }}
                    />
                    <span className="truncate text-[11px]">{preset.name}</span>
                    {isActive && <Check className="w-3.5 h-3.5 ml-auto text-slate-900 dark:text-white shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Logo Upload */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Custom Portal Logo</label>
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
              <div className="relative w-32 h-14 bg-slate-50 dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-md flex items-center justify-center overflow-hidden shrink-0">
                {logoPreview ? (
                  <>
                    <img src={logoPreview} alt="Logo preview" className="max-w-full max-h-full object-contain p-2" />
                    <button
                      type="button"
                      onClick={handleClearLogo}
                      className="absolute top-1 right-1 p-0.5 bg-black/60 hover:bg-black/80 rounded-full text-white transition-colors cursor-pointer"
                      title="Remove logo"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </>
                ) : (
                  <div className="flex flex-col items-center text-slate-400 dark:text-slate-500 p-2 text-center">
                    <Flame className="w-5 h-5 text-slate-300 dark:text-slate-600 mb-0.5" />
                    <span className="text-[9px] font-mono leading-none">Default Icon</span>
                  </div>
                )}
              </div>

              <div className="flex-1">
                <input
                  type="file"
                  id="logo-upload"
                  name="logo"
                  accept="image/png, image/jpeg, image/jpg"
                  onChange={handleLogoChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => document.getElementById("logo-upload")?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 w-full sm:w-auto justify-center text-xs font-semibold cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload Image
                </button>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-2">
                  Format: PNG or JPG. Max file size: 1MB. Recommend aspect ratio 3:1 or horizontal logo.
                </p>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800" />

          {/* Submit */}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isPending}
              className="text-white hover:brightness-95 transition-all font-semibold text-xs rounded-md px-5 py-2 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: themeColor }}
            >
              {isPending ? "Saving Changes..." : "Save Branding Configuration"}
            </button>
          </div>
        </form>
      </div>

      {/* ── Live Preview Mock-up Panel ───────────────────────────── */}
      <div className="xl:col-span-5 flex flex-col gap-4">
        <div className="bg-slate-900 dark:bg-[#0F172A] rounded-lg border border-slate-800 px-4 py-3 text-white flex items-center gap-2">
          <Eye className="w-4 h-4 text-slate-400" />
          <span className="text-xs font-semibold">Real-Time Interface Mock-up</span>
        </div>

        {/* Mockup Container */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-950 aspect-video flex flex-col flex-1 min-h-[360px]">
          {/* Header Bar */}
          <div className="bg-white dark:bg-[#0F172A] border-b border-slate-200 dark:border-slate-800 px-4 py-2.5 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
            </div>
            <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
              distributor-preview
            </span>
          </div>

          {/* Layout Body */}
          <div className="flex flex-1 min-h-0">
            {/* Mock Sidebar */}
            <div className="w-36 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col justify-between p-2.5 shrink-0">
              <div className="space-y-4">
                {/* Logo wrapper */}
                <div className="flex items-center gap-1.5 pb-2 border-b border-slate-100 dark:border-slate-800">
                  {logoPreview ? (
                    <img src={logoPreview} alt="Logo" className="w-5 h-5 object-contain" />
                  ) : (
                    <div
                      className="w-5 h-5 rounded flex items-center justify-center text-[10px] text-white shrink-0"
                      style={{ backgroundColor: themeColor }}
                    >
                      <Flame className="w-3.5 h-3.5" />
                    </div>
                  )}
                  <span className="text-[10px] font-bold text-slate-800 dark:text-slate-100 truncate max-w-[90px]">
                    {name || "GasAgency"}
                  </span>
                </div>

                {/* Mock nav items */}
                <div className="space-y-1.5">
                  <div
                    className="flex items-center gap-1.5 px-2 py-1 rounded text-[9px] font-medium"
                    style={{ backgroundColor: `${themeColor}18`, color: themeColor }}
                  >
                    <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: themeColor }} />
                    Dashboard
                  </div>
                  {["Inventory", "Godown", "Customers", "Staff"].map((item) => (
                    <div
                      key={item}
                      className="flex items-center gap-1.5 px-2 py-1 rounded text-[9px] text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                    >
                      <div className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
                      {item}
                    </div>
                  ))}
                </div>
              </div>

              {/* Mock footer user */}
              <div className="border-t border-slate-100 dark:border-slate-800 pt-2 flex items-center gap-1.5">
                <div
                  className="w-4.5 h-4.5 rounded-full flex items-center justify-center text-[8px] font-bold text-white shrink-0"
                  style={{ backgroundColor: themeColor }}
                >
                  JD
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[8px] font-semibold text-slate-800 dark:text-slate-200 leading-none truncate">John Doe</p>
                  <p className="text-[7px] text-slate-400 dark:text-slate-500 leading-none">Distributor Admin</p>
                </div>
              </div>
            </div>

            {/* Mock Main Content Area */}
            <div className="flex-1 p-3.5 overflow-y-auto">
              <div className="flex items-center justify-between mb-3.5">
                <h3 className="text-[11px] font-bold text-slate-800 dark:text-slate-100">Inventory Status</h3>
                <span className="text-[8px] bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 rounded font-medium">
                  Active
                </span>
              </div>

              {/* Sample Card */}
              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-md p-3 space-y-3">
                <div className="space-y-1">
                  <span className="text-[7px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    Total Cylinder Count
                  </span>
                  <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">1,240 Cylinders</p>
                </div>

                <div className="border-t border-slate-200 dark:border-slate-800" />

                <div className="space-y-2.5">
                  <div>
                    <label className="block text-[8px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Quick Filter
                    </label>
                    <input
                      type="text"
                      className="w-full py-1 px-2 text-[9px] rounded border bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                      placeholder="Search cylinders..."
                      readOnly
                      style={{
                        borderColor: themeColor,
                        boxShadow: `0 0 0 1px ${themeColor}22`,
                      }}
                    />
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="text-white justify-center text-[9px] py-1 px-3 flex-1 font-semibold rounded cursor-default"
                      style={{ backgroundColor: themeColor }}
                    >
                      Export Report
                    </button>
                    <button
                      type="button"
                      className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 justify-center text-[9px] py-1 px-3 flex-1 font-semibold rounded cursor-default"
                    >
                      Settings
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
