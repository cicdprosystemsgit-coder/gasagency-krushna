interface AuthHeroIllustrationProps {
  variant?: "login" | "signup" | "2fa";
  className?: string;
}

/**
 * Clean flat-vector illustration tailored to GasAgency Pro (LPG cylinders,
 * delivery fleet & mobile verification), styled in the webapp Royal Blue & Slate palette.
 */
export function AuthHeroIllustration({
  variant = "login",
  className = "w-56 sm:w-64 h-auto mx-auto select-none",
}: AuthHeroIllustrationProps) {
  if (variant === "signup") {
    return (
      <svg
        viewBox="0 0 280 175"
        className={className}
        aria-hidden="true"
      >
        {/* Soft Royal-Blue backdrop circle & UI cards */}
        <circle cx="148" cy="88" r="68" fill="#EFF6FF" />
        <rect x="44" y="42" width="84" height="58" rx="8" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1" />
        <line x1="56" y1="56" x2="104" y2="56" stroke="#93C5FD" strokeWidth="3" strokeLinecap="round" />
        <line x1="56" y1="67" x2="92" y2="67" stroke="#CBD5E1" strokeWidth="3" strokeLinecap="round" />
        <line x1="56" y1="78" x2="112" y2="78" stroke="#E2E8F0" strokeWidth="3" strokeLinecap="round" />

        <rect x="172" y="54" width="76" height="56" rx="8" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1" />
        <line x1="184" y1="70" x2="232" y2="70" stroke="#93C5FD" strokeWidth="3" strokeLinecap="round" />
        <line x1="184" y1="82" x2="220" y2="82" stroke="#E2E8F0" strokeWidth="3" strokeLinecap="round" />

        {/* Plant accent on right */}
        <path d="M188 152c0-18 10-30 22-36-2 15-8 27-22 36z" fill="#1D4ED8" />
        <path d="M186 152c6-16 18-24 30-26-5 13-14 22-30 26z" fill="#3B82F6" />

        {/* Central Smartphone Registration Card */}
        <rect x="108" y="24" width="74" height="128" rx="13" fill="#0F172A" />
        <rect x="113" y="31" width="64" height="114" rx="9" fill="#FFFFFF" />
        {/* Speaker notch */}
        <rect x="136" y="34" width="18" height="3" rx="1.5" fill="#CBD5E1" />

        {/* Mini LPG Flame Avatar inside Phone */}
        <circle cx="145" cy="54" r="11" fill="#EFF6FF" />
        <path
          d="M145 46c3.4 3.6 5.2 6.3 5.2 9a5.2 5.2 0 1 1-10.4 0c0-2.7 1.8-5.4 5.2-9z"
          fill="#F97316"
        />

        {/* Form lines inside phone */}
        <rect x="122" y="73" width="46" height="9" rx="4.5" fill="#F1F5F9" />
        <rect x="122" y="88" width="46" height="9" rx="4.5" fill="#F1F5F9" />
        <rect x="122" y="103" width="46" height="9" rx="4.5" fill="#F1F5F9" />
        <rect x="126" y="121" width="38" height="11" rx="5.5" fill="#2563EB" />

        {/* Padlock Badge top right */}
        <g transform="translate(174 18)">
          <path d="M10 14V9a7 7 0 0 1 14 0v5" fill="none" stroke="#1D4ED8" strokeWidth="3.5" strokeLinecap="round" />
          <rect x="5" y="13" width="24" height="20" rx="5" fill="#2563EB" />
          <circle cx="17" cy="22" r="2.5" fill="#FFFFFF" />
          <rect x="16" y="23" width="2" height="5" rx="1" fill="#FFFFFF" />
        </g>

        {/* LPG Cylinder + Operator Character on Left */}
        <g transform="translate(62 96)">
          <rect x="0" y="16" width="26" height="36" rx="7" fill="#2563EB" />
          <rect x="5" y="10" width="16" height="6" rx="2.5" fill="#0F172A" />
          <rect x="9" y="6" width="8" height="4" rx="1.5" fill="#94A3B8" />
          <path d="M13 24c2.8 3 4.2 5.2 4.2 7.5a4.2 4.2 0 1 1-8.4 0c0-2.3 1.4-4.5 4.2-7.5z" fill="#FDBA74" />
        </g>

        {/* Standing Person */}
        <circle cx="98" cy="64" r="6.5" fill="#0F172A" />
        <path d="M90 73c0-3 3-5 8-5h5l14-4-2 6-11 4v26h-6V85h-2v15h-6V73z" fill="#0F172A" />
        <path d="M92 100h6v48h-6zM100 100h6v48h-6z" fill="#1E293B" />

        {/* Ground line */}
        <line x1="36" y1="152" x2="244" y2="152" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 280 175"
      className={className}
      aria-hidden="true"
    >
      {/* Subtle window lines + soft blue circular backdrop */}
      <circle cx="144" cy="92" r="66" fill="#DBEAFE" />
      <g stroke="#CBD5E1" strokeWidth="1.2">
        <line x1="48" y1="32" x2="100" y2="32" />
        <line x1="48" y1="40" x2="100" y2="40" />
        <line x1="48" y1="48" x2="100" y2="48" />
        <line x1="48" y1="56" x2="100" y2="56" />
        <line x1="48" y1="64" x2="100" y2="64" />
      </g>

      {/* Floating Notification / Security Envelope Card top right */}
      <g transform="translate(186 42) rotate(12)">
        <rect x="0" y="0" width="38" height="26" rx="4" fill="#FFFFFF" stroke="#2563EB" strokeWidth="1.6" />
        <path d="M2 3l17 12L36 3" fill="none" stroke="#2563EB" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </g>

      {/* Smartphone Frame */}
      <rect x="92" y="20" width="76" height="132" rx="13" fill="#0F172A" />
      <rect x="97" y="27" width="66" height="118" rx="9" fill="#FFFFFF" />
      <rect x="122" y="30" width="16" height="3" rx="1.5" fill="#CBD5E1" />

      {/* Shield + Flame / Check inside Phone */}
      <path
        d="M130 42l15 5.5v10.5c0 9-6.2 16.5-15 19.5-8.8-3-15-10.5-15-19.5V47.5L130 42z"
        fill="#2563EB"
      />
      {variant === "2fa" ? (
        <path
          d="M123.5 59.5l4.2 4.2 9-9"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M130 49c3.8 4.2 5.8 7.3 5.8 10.4a5.8 5.8 0 1 1-11.6 0c0-3.1 2-6.2 5.8-10.4z"
          fill="#FB923C"
        />
      )}

      {/* OTP / PIN Dots Row */}
      <g fill="none" stroke="#93C5FD" strokeWidth="1.2">
        <rect x="106" y="84" width="7" height="9" rx="1.5" />
        <rect x="116" y="84" width="7" height="9" rx="1.5" />
        <rect x="126" y="84" width="7" height="9" rx="1.5" />
        <rect x="136" y="84" width="7" height="9" rx="1.5" />
        <rect x="146" y="84" width="7" height="9" rx="1.5" />
      </g>
      <rect x="114" y="100" width="32" height="8" rx="4" fill="#2563EB" />

      {/* Keypad Grid inside bottom of Phone */}
      <g fill="#E2E8F0">
        <rect x="108" y="114" width="12" height="7" rx="2" />
        <rect x="124" y="114" width="12" height="7" rx="2" />
        <rect x="140" y="114" width="12" height="7" rx="2" />
        <rect x="108" y="124" width="12" height="7" rx="2" />
        <rect x="124" y="124" width="12" height="7" rx="2" />
        <rect x="140" y="124" width="12" height="7" rx="2" />
      </g>

      {/* LPG Cylinder on Left */}
      <g transform="translate(52 104)">
        <rect x="2" y="12" width="26" height="36" rx="7" fill="#2563EB" />
        <rect x="7" y="6" width="16" height="6" rx="2.5" fill="#0F172A" />
        <rect x="11" y="2" width="8" height="4" rx="1.5" fill="#94A3B8" />
        <path d="M15 21c2.6 2.8 4 4.9 4 7a4 4 0 1 1-8 0c0-2.1 1.4-4.2 4-7z" fill="#FDBA74" />
      </g>

      {/* Seated Delivery Operator / Staff Character on Right */}
      <g transform="translate(154 88)">
        <path d="M18 50c12-4 22-3 32 4l-3 7c-10-4-19-3-30 1z" fill="#0F172A" />
        <path d="M12 56l26-6 3 6-26 8z" fill="#1E293B" />
        <path d="M24 26c6 0 11 4 13 12l3 14H18l2-18c1-5 2-8 4-8z" fill="#0F172A" />
        <circle cx="29" cy="17" r="6.5" fill="#3B82F6" />
        <path d="M23 15c1-5 11-6 13 1-3-1-9-1-13-1z" fill="#0F172A" />
        <rect x="7" y="34" width="9" height="6" rx="1.5" fill="#2563EB" transform="rotate(-15 7 34)" />
      </g>

      {/* Ground baseline */}
      <line x1="36" y1="152" x2="244" y2="152" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
