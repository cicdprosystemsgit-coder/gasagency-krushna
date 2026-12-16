import { CheckCircle2, Clock, Lock, ShieldOff, Unlock, AlertTriangle, HelpCircle } from "lucide-react";
import { accessStateLabel, type AgencyAccess } from "@/lib/subscription-access";

const STYLE = {
  ACTIVE:   { bg: "#DCFCE7", color: "#15803D", Icon: CheckCircle2 },
  TRIAL:    { bg: "#E0F2FE", color: "#0369A1", Icon: Clock },
  EXPIRING: { bg: "#FEF9C3", color: "#A16207", Icon: Clock },
  GRACE:    { bg: "#FFEDD5", color: "#C2410C", Icon: AlertTriangle },
  LOCKED:   { bg: "#FEE2E2", color: "#B91C1C", Icon: Lock },
  MANUAL:   { bg: "#FEE2E2", color: "#991B1B", Icon: ShieldOff },
  OVERRIDE: { bg: "#DBEAFE", color: "#1D4ED8", Icon: Unlock },
  UNMANAGED:{ bg: "#F4F4F5", color: "#52525B", Icon: HelpCircle },
} as const;

export function accessStyle(access: AgencyAccess) {
  if (access.state === "LOCKED") return access.reason === "MANUAL_LOCK" ? STYLE.MANUAL : STYLE.LOCKED;
  if (access.state === "GRACE") return STYLE.GRACE;
  if (access.state === "EXPIRING_SOON") return STYLE.EXPIRING;
  if (access.reason === "OVERRIDE") return STYLE.OVERRIDE;
  if (access.reason === "UNMANAGED") return STYLE.UNMANAGED;
  if (access.reason === "TRIAL") return STYLE.TRIAL;
  return STYLE.ACTIVE;
}

export function AccessBadge({ access }: { access: AgencyAccess }) {
  const s = accessStyle(access);
  return (
    <span
      className="inline-flex items-center gap-1 w-fit whitespace-nowrap text-[11px] font-semibold px-2 py-0.5 rounded-full"
      style={{ background: s.bg, color: s.color }}
    >
      <s.Icon className="w-3 h-3" />
      {accessStateLabel(access)}
    </span>
  );
}
