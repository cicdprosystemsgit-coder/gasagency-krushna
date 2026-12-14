"use client";

import { useState, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  User,
  Mail,
  Phone,
  Shield,
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  Hash,
  Building2,
  Camera,
  Trash2,
  Check,
  X,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  Pencil,
  Laptop,
  Smartphone,
  LogOut,
  Eye,
  EyeOff,
  Copy,
  Move3d,
  Pause,
  Play,
  RotateCcw,
  ArrowRight,
  Lock,
  MapPin,
} from "lucide-react";
import type { UserProfileData } from "@/app/actions/profile";
import {
  updateUserProfile,
  uploadProfileAvatarAction,
  removeProfileAvatarAction,
  signOutOtherDevicesAction,
} from "@/app/actions/profile";
import { cancelSecurityChangeRequest } from "@/app/actions/security-requests";
import { TwoFactorToggle } from "@/components/auth/TwoFactorToggle";
import { CredentialChangeModal } from "@/components/profile/CredentialChangeModal";
import {
  LandingHeroWebGLStudio,
  type CylinderVariantId,
} from "@/components/landing/LandingHeroWebGLStudio";

interface UserProfileViewProps {
  initialProfile: UserProfileData;
}

type ProfileTab = "overview" | "security" | "sessions";

const ROLE_META: Record<
  string,
  { label: string; badgeClass: string; scopeSummary: string }
> = {
  ADMIN: {
    label: "Administrator",
    badgeClass:
      "bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100",
    scopeSummary: "Full agency governance, security approvals, and financial ledger control",
  },
  MANAGER: {
    label: "Agency Manager",
    badgeClass:
      "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/70",
    scopeSummary: "Daily operations, route dispatch supervision, and staff attendance oversight",
  },
  CASHIER: {
    label: "Cashier",
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70",
    scopeSummary: "Counter collections, denomination reconciliation, and settlement ledgers",
  },
  GODOWN_KEEPER: {
    label: "Godown Keeper",
    badgeClass:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70",
    scopeSummary: "Plant arrivals, cylinder stock inventory, and empty return verification",
  },
  STAFF: {
    label: "Office Staff",
    badgeClass:
      "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    scopeSummary: "Customer bookings, KYC records, and back-office support workflows",
  },
  DELIVERY_BOY: {
    label: "Delivery Executive",
    badgeClass:
      "bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800/70",
    scopeSummary: "Assigned runsheets, doorstep cylinder delivery, and field cash collection",
  },
};

const MODEL_VARIANTS: Array<{ id: CylinderVariantId; label: string; spec: string }> = [
  { id: "domestic", label: "14.2kg", spec: "Domestic Steel Cylinder" },
  { id: "commercial", label: "19kg", spec: "Commercial B2B Unit" },
  { id: "mini", label: "5kg", spec: "FTL Compact Unit" },
  { id: "uv", label: "UV Mesh", spec: "GLB Wireframe Topology" },
];

function parseUserAgent(ua: string | null) {
  if (!ua) {
    return {
      device: "Unknown Device",
      browser: "Web Session",
      isMobile: false,
    };
  }
  const lower = ua.toLowerCase();
  const isMobile = /iphone|android|mobile|ipad/i.test(ua);
  let browser = "Browser";
  if (lower.includes("edg/")) browser = "Microsoft Edge";
  else if (lower.includes("chrome/")) browser = "Google Chrome";
  else if (lower.includes("firefox/")) browser = "Mozilla Firefox";
  else if (lower.includes("safari/")) browser = "Safari";

  let os = "Desktop";
  if (lower.includes("windows")) os = "Windows";
  else if (lower.includes("mac os")) os = "macOS";
  else if (lower.includes("iphone")) os = "iPhone";
  else if (lower.includes("android")) os = "Android";
  else if (lower.includes("linux")) os = "Linux";

  return { device: `${os}`, browser, isMobile };
}

function maskBankAccount(accountNo: string | null): string {
  if (!accountNo) return "Not configured";
  const cleaned = accountNo.trim();
  if (cleaned.length <= 4) return cleaned;
  return `•••• •••• ${cleaned.slice(-4)}`;
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function UserProfileView({ initialProfile }: UserProfileViewProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [profile, setProfile] = useState<UserProfileData>(initialProfile);
  const [activeTab, setActiveTab] = useState<ProfileTab>("overview");
  const [isEditing, setIsEditing] = useState(false);
  const [showBankAccount, setShowBankAccount] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Form states
  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(profile.phone || "");
  const [bankName, setBankName] = useState(profile.bankName || "");
  const [bankAccountNo, setBankAccountNo] = useState(profile.bankAccountNo || "");
  const [ifscCode, setIfscCode] = useState(profile.ifscCode || "");

  // 3D GLB Station Viewport state
  const [modelVariant, setModelVariant] = useState<CylinderVariantId>("domestic");
  const [modelAutoRotate, setModelAutoRotate] = useState(true);
  const [modelResetCounter, setModelResetCounter] = useState(0);

  // Loading & async transitions
  const [isPending, startTransition] = useTransition();
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isSigningOutOthers, setIsSigningOutOthers] = useState(false);

  // Modals
  const [credentialModal, setCredentialModal] = useState<{
    isOpen: boolean;
    type: "CHANGE_PASSWORD" | "CHANGE_PIN";
    approvalToken?: string | null;
  }>({
    isOpen: false,
    type: "CHANGE_PASSWORD",
    approvalToken: null,
  });

  const roleMeta = ROLE_META[profile.role] ?? {
    label: profile.role.replace(/_/g, " "),
    badgeClass:
      "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    scopeSummary: "Standard workspace member access",
  };

  const avatarSrc = profile.avatarUrl || profile.photoBase64 || null;
  const securityScore =
    40 + (profile.twoFactorEnabled ? 35 : 0) + (profile.hasPin ? 25 : 0);

  const initials = profile.name
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const handleCopy = async (label: string, value: string | null | undefined) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      toast.success(`${label} copied to clipboard`);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === label ? null : prev));
      }, 1800);
    } catch {
      toast.error("Unable to copy to clipboard");
    }
  };

  const handleSaveProfile = () => {
    startTransition(async () => {
      const fd = new FormData();
      fd.append("name", name.trim());
      fd.append("phone", phone.trim());
      fd.append("bankName", bankName.trim());
      fd.append("bankAccountNo", bankAccountNo.trim());
      fd.append("ifscCode", ifscCode.trim().toUpperCase());

      const res = await updateUserProfile(fd);
      if (res.error) {
        toast.error(res.error);
      } else {
        setProfile((prev) => ({
          ...prev,
          name: name.trim(),
          phone: phone.trim() || null,
          bankName: bankName.trim() || null,
          bankAccountNo: bankAccountNo.trim() || null,
          ifscCode: ifscCode.trim().toUpperCase() || null,
        }));
        setIsEditing(false);
        toast.success("Profile record updated");
        router.refresh();
      }
    });
  };

  const handleCancelEdit = () => {
    setName(profile.name);
    setPhone(profile.phone || "");
    setBankName(profile.bankName || "");
    setBankAccountNo(profile.bankAccountNo || "");
    setIfscCode(profile.ifscCode || "");
    setIsEditing(false);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingAvatar(true);
    try {
      const fd = new FormData();
      fd.append("avatar", file);
      const res = await uploadProfileAvatarAction(fd);
      if (res.error) {
        toast.error(res.error);
      } else if (res.url) {
        setProfile((prev) => ({ ...prev, avatarUrl: res.url ?? null }));
        toast.success("Profile photo updated");
        router.refresh();
      }
    } catch {
      toast.error("Failed to upload photo");
    } finally {
      setIsUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemoveAvatar = async () => {
    setIsUploadingAvatar(true);
    try {
      const res = await removeProfileAvatarAction();
      if (res.error) {
        toast.error(res.error);
      } else {
        setProfile((prev) => ({ ...prev, avatarUrl: null, photoBase64: null }));
        toast.success("Profile photo removed");
        router.refresh();
      }
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleCancelRequest = async (requestId: string) => {
    startTransition(async () => {
      const res = await cancelSecurityChangeRequest(requestId);
      if (res.error) {
        toast.error(res.error);
      } else {
        toast.success("Security change request cancelled");
        setProfile((prev) => ({
          ...prev,
          activeRequest: null,
          requestHistory: prev.requestHistory.map((r) =>
            r.id === requestId ? { ...r, status: "EXPIRED" as const } : r
          ),
        }));
        router.refresh();
      }
    });
  };

  const handleSignOutOthers = async () => {
    setIsSigningOutOthers(true);
    try {
      const res = await signOutOtherDevicesAction();
      if (res.error) {
        toast.error(res.error);
      } else {
        setProfile((prev) => ({
          ...prev,
          activeSessions:
            res.activeSessions ?? prev.activeSessions.filter((s) => s.isCurrent),
        }));
        toast.success("All other authenticated sessions signed out");
        router.refresh();
      }
    } finally {
      setIsSigningOutOthers(false);
    }
  };

  const activeVariantMeta =
    MODEL_VARIANTS.find((v) => v.id === modelVariant) ?? MODEL_VARIANTS[0];

  const tabs: Array<{
    id: ProfileTab;
    label: string;
    icon: typeof User;
    badge?: number | null;
    indicatorColor?: string | null;
  }> = [
      {
        id: "overview",
        label: "Account & Payouts",
        icon: User,
      },
      {
        id: "security",
        label: "Security & Access",
        icon: ShieldCheck,
        indicatorColor:
          profile.activeRequest?.status === "APPROVED"
            ? "bg-emerald-500"
            : profile.activeRequest?.status === "PENDING"
              ? "bg-amber-500"
              : null,
      },
      {
        id: "sessions",
        label: "Sessions & Audit Log",
        icon: Laptop,
        badge: profile.activeSessions.length,
      },
    ];

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* ── ENTERPRISE IDENTITY & ACCESS HEADER STRIP ──────────────────────── */}
      <section className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-5 sm:px-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          {/* Identity Cluster */}
          <div className="flex items-start sm:items-center gap-4 min-w-0">
            <div className="relative shrink-0">
              <div className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 overflow-hidden flex items-center justify-center">
                {avatarSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={avatarSrc}
                    alt={profile.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-lg font-semibold tracking-tight text-slate-700 dark:text-slate-200">
                    {initials || <User className="w-6 h-6" />}
                  </span>
                )}
              </div>

              {/* Hidden Avatar File Input */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarUpload}
                className="hidden"
                aria-label="Upload profile photo"
              />

              <button
                type="button"
                disabled={isUploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                title="Change profile photo"
                className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {isUploadingAvatar ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                  {profile.name}
                </h1>
                <span
                  className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-md border ${roleMeta.badgeClass}`}
                >
                  {roleMeta.label}
                </span>
                {profile.customRole && (
                  <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200">
                    {profile.customRole}
                  </span>
                )}
                {avatarSrc && (
                  <button
                    type="button"
                    disabled={isUploadingAvatar}
                    onClick={handleRemoveAvatar}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                    title="Remove photo"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span className="hidden sm:inline">Remove photo</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <button
                  type="button"
                  onClick={() => handleCopy("Email", profile.email)}
                  className="inline-flex items-center gap-1.5 font-mono hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer"
                  title="Copy email address"
                >
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  <span>{profile.email}</span>
                  {copiedField === "Email" ? (
                    <Check className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <Copy className="w-3 h-3 opacity-50" />
                  )}
                </button>

                {profile.agency && (
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    <span className="text-slate-700 dark:text-slate-300 font-medium">
                      {profile.agency.name}
                    </span>
                  </span>
                )}

                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-slate-400" />
                  Joined {formatDate(profile.createdAt)}
                </span>
              </div>
            </div>
          </div>

          {/* Right Action & Security Posture Strip */}
          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-4 lg:pr-4 lg:border-r border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Security Posture
                </p>
                <div className="flex items-center gap-2 mt-0.5">
                  <span
                    className={`text-sm font-semibold font-mono tabular-nums ${securityScore >= 85
                        ? "text-emerald-600 dark:text-emerald-400"
                        : securityScore >= 65
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                  >
                    {securityScore}%
                  </span>
                  <div className="w-16 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${securityScore >= 85
                          ? "bg-emerald-600"
                          : securityScore >= 65
                            ? "bg-amber-500"
                            : "bg-rose-500"
                        }`}
                      style={{ width: `${securityScore}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="hidden sm:block">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  2FA Guard
                </p>
                <p
                  className={`text-xs font-semibold mt-0.5 flex items-center gap-1 ${profile.twoFactorEnabled
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-slate-600 dark:text-slate-400"
                    }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${profile.twoFactorEnabled ? "bg-emerald-500" : "bg-slate-400"
                      }`}
                  />
                  {profile.twoFactorEnabled ? "Active" : "Disabled"}
                </p>
              </div>
            </div>

            {activeTab === "overview" && !isEditing ? (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer"
                style={{ backgroundColor: "var(--color-primary, #2563eb)" }}
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Record
              </button>
            ) : activeTab === "overview" && isEditing ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveProfile}
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  style={{ backgroundColor: "var(--color-primary, #2563eb)" }}
                >
                  {isPending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  Save Changes
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setActiveTab("overview");
                  setIsEditing(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Profile
              </button>
            )}
          </div>
        </div>

        {/* Underline Tab Navigation */}
        <div className="px-5 sm:px-6 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/40 flex items-center gap-6 overflow-x-auto scrollbar-none">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id !== "overview" && isEditing) {
                    handleCancelEdit();
                  }
                }}
                className={`relative py-3 text-xs sm:text-sm font-medium whitespace-nowrap inline-flex items-center gap-2 transition-colors cursor-pointer ${isActive
                    ? "text-slate-900 dark:text-white"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                  }`}
              >
                <Icon
                  className="w-4 h-4"
                  style={
                    isActive
                      ? { color: "var(--color-primary, #2563eb)" }
                      : undefined
                  }
                />
                <span>{tab.label}</span>
                {tab.indicatorColor && (
                  <span className={`w-1.5 h-1.5 rounded-full ${tab.indicatorColor}`} />
                )}
                {typeof tab.badge === "number" && (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono tabular-nums rounded bg-slate-200/75 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    {tab.badge}
                  </span>
                )}
                {isActive && (
                  <motion.span
                    layoutId="profile-tab-indicator"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-x-0 bottom-0 h-[2px]"
                    style={{ backgroundColor: "var(--color-primary, #2563eb)" }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* ── TAB 1: ACCOUNT & PAYOUTS ───────────────────────────────────────── */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Primary Ledger (Left 8 Columns) */}
          <div className="lg:col-span-8 space-y-5">
            {/* Personal & Employment Record */}
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Personal & Employment Record
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {roleMeta.scopeSummary}
                  </p>
                </div>
                {isEditing && (
                  <span className="px-2 py-0.5 text-[11px] font-medium rounded border border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800/70 dark:bg-blue-950/60 dark:text-blue-300">
                    Editing Mode
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800/80">
                <div className="p-5 space-y-4">
                  <div>
                    <label
                      htmlFor="profile-full-name"
                      className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Full Legal Name
                    </label>
                    {isEditing ? (
                      <input
                        id="profile-full-name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full h-9 px-3 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary,#2563eb)]"
                        placeholder="Enter full name"
                      />
                    ) : (
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {profile.name}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="profile-phone"
                      className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Contact Mobile Number
                    </label>
                    {isEditing ? (
                      <input
                        id="profile-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full h-9 px-3 text-sm font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary,#2563eb)]"
                        placeholder="+91 98765 43210"
                      />
                    ) : (
                      <p className="text-sm font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {profile.phone || "Not configured"}
                      </p>
                    )}
                  </div>
                </div>

                <div className="p-5 space-y-4">
                  <div>
                    <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                      Registered Work Email
                    </span>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-mono text-slate-800 dark:text-slate-200 truncate">
                        {profile.email}
                      </span>
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300 shrink-0">
                        <Lock className="w-2.5 h-2.5" />
                        Verified
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        System Role
                      </span>
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {roleMeta.label}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        Member Since
                      </span>
                      <span className="text-sm font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {formatDate(profile.createdAt)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Payroll & Settlement Bank Account */}
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Payroll & Settlement Bank Account
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Used for monthly salary disbursement, field allowance, and expense reimbursements.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400">
                  <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  AES-256 Encrypted
                </span>
              </div>

              <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="profile-bank-name"
                    className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                  >
                    Bank Institution
                  </label>
                  {isEditing ? (
                    <input
                      id="profile-bank-name"
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g. State Bank of India"
                      className="w-full h-9 px-3 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary,#2563eb)]"
                    />
                  ) : (
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {profile.bankName || "Not configured"}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="profile-bank-acct"
                    className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                  >
                    Account Number
                  </label>
                  {isEditing ? (
                    <input
                      id="profile-bank-acct"
                      type="text"
                      value={bankAccountNo}
                      onChange={(e) => setBankAccountNo(e.target.value)}
                      placeholder="Enter account number"
                      className="w-full h-9 px-3 text-sm font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary,#2563eb)]"
                    />
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {showBankAccount
                          ? profile.bankAccountNo || "Not configured"
                          : maskBankAccount(profile.bankAccountNo)}
                      </span>
                      {profile.bankAccountNo && (
                        <>
                          <button
                            type="button"
                            onClick={() => setShowBankAccount((v) => !v)}
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                            title={showBankAccount ? "Mask account number" : "Reveal account number"}
                          >
                            {showBankAccount ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy("Account number", profile.bankAccountNo)
                            }
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                            title="Copy account number"
                          >
                            {copiedField === "Account number" ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="profile-ifsc"
                    className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                  >
                    IFSC Code
                  </label>
                  {isEditing ? (
                    <input
                      id="profile-ifsc"
                      type="text"
                      value={ifscCode}
                      onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                      placeholder="SBIN0001234"
                      maxLength={11}
                      className="w-full h-9 px-3 text-sm font-mono uppercase tracking-wider rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary,#2563eb)]"
                    />
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-mono uppercase tracking-wider text-slate-900 dark:text-slate-100">
                        {profile.ifscCode || "—"}
                      </span>
                      {profile.ifscCode && (
                        <button
                          type="button"
                          onClick={() => handleCopy("IFSC Code", profile.ifscCode)}
                          className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                          title="Copy IFSC code"
                        >
                          {copiedField === "IFSC Code" ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Agency Affiliation Directory */}
            {profile.agency && (
              <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Assigned Agency & Depot
                    </h2>
                  </div>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    Active Tenant
                  </span>
                </div>

                <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                      Distributor Name
                    </span>
                    <p className="font-medium text-slate-900 dark:text-slate-100">
                      {profile.agency.name}
                    </p>
                  </div>

                  <div>
                    <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                      Agency Support Desk
                    </span>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-slate-700 dark:text-slate-300">
                      {profile.agency.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3 text-slate-400" />
                          {profile.agency.phone}
                        </span>
                      )}
                      {profile.agency.email && (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="w-3 h-3 text-slate-400" />
                          {profile.agency.email}
                        </span>
                      )}
                    </div>
                  </div>

                  {profile.agency.address && (
                    <div className="sm:col-span-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                      <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                        Registered Office / Depot Address
                      </span>
                      <p className="text-xs text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                        <span>{profile.agency.address}</span>
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Contextual Right Rail (4 Columns) */}
          <aside className="lg:col-span-4 space-y-5">
            {/* Real-Time Blender GLB Depot Asset Preview */}
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-900/50">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      Depot 3D Asset Twin
                    </h3>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                    <Move3d className="w-3 h-3" />
                    Drag to inspect 360°
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setModelAutoRotate((prev) => !prev)}
                    aria-label={modelAutoRotate ? "Pause 3D rotation" : "Play 3D rotation"}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                  >
                    {modelAutoRotate ? (
                      <>
                        <Pause className="w-3 h-3" />
                        <span>Orbit</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" />
                        <span>Play</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setModelResetCounter((c) => c + 1)}
                    aria-label="Reset 3D camera view"
                    title="Reset camera"
                    className="p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* WebGL2 GLB Canvas */}
              <div className="relative h-[220px] w-full bg-[#F1F5F9] dark:bg-[#0B1220]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-30 dark:opacity-20"
                  style={{
                    backgroundImage:
                      "radial-gradient(circle at 1px 1px, rgba(100,116,139,0.28) 1px, transparent 0)",
                    backgroundSize: "18px 18px",
                  }}
                />
                <LandingHeroWebGLStudio
                  variant={modelVariant}
                  resetCounter={modelResetCounter}
                  autoRotate={modelAutoRotate}
                />
              </div>

              {/* Variant Selector */}
              <div className="px-3 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
                {MODEL_VARIANTS.map((opt) => {
                  const selected = opt.id === modelVariant;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setModelVariant(opt.id)}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${selected
                          ? "text-white"
                          : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-slate-300"
                        }`}
                      style={
                        selected
                          ? { backgroundColor: "var(--color-primary, #2563eb)" }
                          : undefined
                      }
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {activeVariantMeta.spec}
                </span>
                <span className="font-mono text-slate-400 dark:text-slate-500">
                  GLB • WebGL2
                </span>
              </div>
            </div>

            {/* Security Readiness Checklist */}
            <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Access Readiness
                </h3>
                <span className="text-xs font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                  {securityScore}%
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                <div className="px-4 py-2.5 flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Authenticator 2FA</span>
                  <span
                    className={`font-medium ${profile.twoFactorEnabled
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-amber-600 dark:text-amber-400"
                      }`}
                  >
                    {profile.twoFactorEnabled ? "Enabled" : "Not set"}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Security PIN</span>
                  <span
                    className={`font-medium ${profile.hasPin
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-amber-600 dark:text-amber-400"
                      }`}
                  >
                    {profile.hasPin ? "Configured" : "Not set"}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Last Password Change</span>
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {profile.passwordChangedAt ? formatDate(profile.passwordChangedAt) : "Initial"}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Active Sessions</span>
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {profile.activeSessions.length}
                  </span>
                </div>
              </div>

              <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-900/40 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setActiveTab("security")}
                  className="w-full inline-flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-[var(--color-primary,#2563eb)] transition-colors cursor-pointer"
                >
                  <span>Manage credentials & 2FA</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* ── TAB 2: SECURITY & ACCESS ───────────────────────────────────────── */}
      {activeTab === "security" && (
        <div className="space-y-5">
          {/* Active Request Status Strip */}
          {profile.activeRequest && (
            <div
              className={`rounded-lg border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${profile.activeRequest.status === "APPROVED"
                  ? "bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70"
                  : "bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70"
                }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${profile.activeRequest.status === "APPROVED"
                      ? "bg-emerald-100 dark:bg-emerald-900/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300"
                      : "bg-amber-100 dark:bg-amber-900/50 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300"
                    }`}
                >
                  {profile.activeRequest.status === "APPROVED" ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <Clock className="w-4 h-4" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {profile.activeRequest.status === "APPROVED"
                      ? `Approved: ${profile.activeRequest.type.replace(/_/g, " ")}`
                      : `Pending Review: ${profile.activeRequest.type.replace(/_/g, " ")}`}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {profile.activeRequest.status === "APPROVED"
                      ? "Administrator approval is active. Complete the update before the approval window expires."
                      : "Awaiting administrator approval to modify credentials without an authenticator token."}
                  </p>
                  {profile.activeRequest.adminResponseNote && (
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-1">
                      Note: &ldquo;{profile.activeRequest.adminResponseNote}&rdquo;
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {profile.activeRequest.status === "APPROVED" ? (
                  <button
                    type="button"
                    onClick={() =>
                      setCredentialModal({
                        isOpen: true,
                        type: profile.activeRequest!.type as
                          | "CHANGE_PASSWORD"
                          | "CHANGE_PIN",
                        approvalToken: profile.activeRequest!.approvalToken,
                      })
                    }
                    className="px-3.5 py-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Enter New {profile.activeRequest.type === "CHANGE_PASSWORD" ? "Password" : "PIN"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleCancelRequest(profile.activeRequest!.id)}
                    disabled={isPending}
                    className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                  >
                    Cancel Request
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Security Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Security Score
                </span>
                {securityScore >= 85 ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                )}
              </div>
              <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {securityScore}%
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {profile.twoFactorEnabled && profile.hasPin
                  ? "Hardware-backed 2FA & PIN active"
                  : "Enable 2FA and Security PIN for 100%"}
              </p>
            </div>

            <div className="p-4 sm:p-5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Two-Factor Authenticator
              </span>
              <p className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-1">
                {profile.twoFactorEnabled ? "Protected (TOTP)" : "Not Configured"}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {profile.twoFactorEnabled
                  ? "Allows self-service credential changes"
                  : "Requires admin approval for credential edits"}
              </p>
            </div>

            <div className="p-4 sm:p-5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Last Credential Rotation
              </span>
              <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {profile.passwordChangedAt
                  ? formatDate(profile.passwordChangedAt)
                  : "Not rotated"}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Security PIN: {profile.hasPin ? "Configured" : "Not configured"}
              </p>
            </div>
          </div>

          {/* Authenticator App Control */}
          <TwoFactorToggle
            variant="card"
            onStatusChange={(enabled) => {
              setProfile((prev) => ({ ...prev, twoFactorEnabled: enabled }));
            }}
          />

          {/* Credential Controls Table */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50/70 dark:bg-slate-900/50">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Credentials & Transaction Authorization
              </h2>
            </div>

            {/* Account Password */}
            <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Account Password
                    </h3>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400">
                      {profile.passwordChangedAt
                        ? `Updated ${formatDate(profile.passwordChangedAt)}`
                        : "Default policy"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Used for desktop portal sign-in. Changing requires 2FA verification or administrator sign-off.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  setCredentialModal({
                    isOpen: true,
                    type: "CHANGE_PASSWORD",
                    approvalToken:
                      profile.activeRequest?.type === "CHANGE_PASSWORD" &&
                        profile.activeRequest?.status === "APPROVED"
                        ? profile.activeRequest.approvalToken
                        : null,
                  })
                }
                className="px-3.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors cursor-pointer shrink-0"
              >
                Change Password
              </button>
            </div>

            {/* Security PIN */}
            <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                  <Hash className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Quick Security PIN
                    </h3>
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-medium rounded border ${profile.hasPin
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60"
                          : "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700"
                        }`}
                    >
                      {profile.hasPin ? "Configured" : "Not Set"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    4 to 6 digit numeric code used to authorize sensitive shift closes and quick unlock operations.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  setCredentialModal({
                    isOpen: true,
                    type: "CHANGE_PIN",
                    approvalToken:
                      profile.activeRequest?.type === "CHANGE_PIN" &&
                        profile.activeRequest?.status === "APPROVED"
                        ? profile.activeRequest.approvalToken
                        : null,
                  })
                }
                className="px-3.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors cursor-pointer shrink-0"
              >
                {profile.hasPin ? "Change PIN" : "Set PIN"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 3: SESSIONS & AUDIT LOG ────────────────────────────────────── */}
      {activeTab === "sessions" && (
        <div className="space-y-5">
          {/* Active Authenticated Sessions */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Active Authenticated Sessions
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Review browsers and mobile terminals currently holding an active session token.
                </p>
              </div>

              {profile.activeSessions.length > 1 && (
                <button
                  type="button"
                  onClick={handleSignOutOthers}
                  disabled={isSigningOutOthers}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-xs font-semibold text-rose-700 dark:text-rose-300 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {isSigningOutOthers ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5" />
                  )}
                  Sign out other devices
                </button>
              )}
            </div>

            {profile.activeSessions.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                No active device sessions recorded.
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-5">Device & Client</th>
                        <th className="py-2.5 px-4">IP Address</th>
                        <th className="py-2.5 px-4">Last Activity</th>
                        <th className="py-2.5 px-4">Signed In</th>
                        <th className="py-2.5 px-5 text-right">State</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                      {profile.activeSessions.map((sess) => {
                        const parsed = parseUserAgent(sess.userAgent);
                        return (
                          <tr
                            key={sess.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                          >
                            <td className="py-3 px-5">
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                                  {parsed.isMobile ? (
                                    <Smartphone className="w-4 h-4" />
                                  ) : (
                                    <Laptop className="w-4 h-4" />
                                  )}
                                </div>
                                <div>
                                  <p className="font-medium text-slate-900 dark:text-slate-100">
                                    {parsed.device} • {parsed.browser}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {sess.ipAddress || "Unknown IP"}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {formatDateTime(sess.lastUsedAt)}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {formatDate(sess.createdAt)}
                            </td>
                            <td className="py-3 px-5 text-right">
                              {sess.isCurrent ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300 text-[11px] font-medium">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                  Current session
                                </span>
                              ) : (
                                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                  Active
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                  {profile.activeSessions.map((sess) => {
                    const parsed = parseUserAgent(sess.userAgent);
                    return (
                      <div key={sess.id} className="p-4 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {parsed.device} • {parsed.browser}
                          </span>
                          {sess.isCurrent && (
                            <span className="px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300 text-[10px] font-medium">
                              Current
                            </span>
                          )}
                        </div>
                        <p className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {sess.ipAddress || "Unknown IP"} • Last seen{" "}
                          {formatDateTime(sess.lastUsedAt)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Security Request Audit Log */}
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Security Request Audit Trail
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Historical record of password and security PIN reset approvals.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {profile.requestHistory.length} records
              </span>
            </div>

            {profile.requestHistory.length === 0 ? (
              <div className="px-5 py-10 text-center space-y-1.5">
                <Shield className="w-6 h-6 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  No security change requests recorded
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Requests submitted for admin approval appear here with reviewer status.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {profile.requestHistory.map((req) => {
                  const statusTone =
                    req.status === "APPROVED" || req.status === "COMPLETED"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60"
                      : req.status === "REJECTED"
                        ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60"
                        : req.status === "PENDING"
                          ? "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60"
                          : "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700";

                  return (
                    <div
                      key={req.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-7 h-7 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center shrink-0 mt-0.5">
                          {req.status === "APPROVED" || req.status === "COMPLETED" ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : req.status === "REJECTED" ? (
                            <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          )}
                        </div>
                        <div>
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {req.type.replace(/_/g, " ")}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                            Submitted {formatDateTime(req.createdAt)}
                            {req.reviewedAt ? ` • Reviewed ${formatDate(req.reviewedAt)}` : ""}
                          </p>
                          {req.userNote && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                              Reason: {req.userNote}
                            </p>
                          )}
                          {req.adminResponseNote && (
                            <p className="text-[11px] text-slate-700 dark:text-slate-200 mt-0.5 font-medium">
                              Reviewer Note: &ldquo;{req.adminResponseNote}&rdquo;
                            </p>
                          )}
                        </div>
                      </div>

                      <span
                        className={`self-start sm:self-center px-2 py-0.5 rounded border text-[11px] font-medium shrink-0 ${statusTone}`}
                      >
                        {req.status}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Credential Change Modal */}
      <CredentialChangeModal
        isOpen={credentialModal.isOpen}
        onClose={() => setCredentialModal((prev) => ({ ...prev, isOpen: false }))}
        type={credentialModal.type}
        hasMFA={profile.twoFactorEnabled}
        approvalToken={credentialModal.approvalToken}
        onSuccess={() => {
          router.refresh();
          setActiveTab("security");
        }}
        onOpenMfaSetup={() => {
          setCredentialModal((prev) => ({ ...prev, isOpen: false }));
          setActiveTab("security");
        }}
      />
    </div>
  );
}
