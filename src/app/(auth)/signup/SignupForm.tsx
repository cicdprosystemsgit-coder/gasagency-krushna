"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  signupAgencyAction,
  verifyAgencySignupOtpAction,
  resendSignupOtpAction,
  type SignupState,
} from "@/app/actions/signup";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import {
  Building2,
  MapPin,
  User,
  Phone,
  Mail,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Hash,
  Flame,
  RefreshCw,
  ArrowRight,
  Sparkles,
} from "lucide-react";

const initialState: SignupState = {};

const INPUT_CLASS =
  "w-full pl-11 pr-4 py-3 rounded-full bg-[#F1F5F9] dark:bg-slate-800/90 border border-transparent focus:border-blue-600 dark:focus:border-blue-500 focus:bg-white dark:focus:bg-slate-800 text-[13.5px] font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none transition-all";

export default function SignupForm() {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(signupAgencyAction, initialState);
  const [otpState, setOtpState] = useState<SignupState | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [passwordValue, setPasswordValue] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resendingOtp, setResendingOtp] = useState(false);
  const [resendNotice, setResendNotice] = useState<string | null>(null);

  const activeState = otpState ?? state;

  const passwordRules = [
    { label: "8+ chars", met: passwordValue.length >= 8 },
    { label: "Uppercase", met: /[A-Z]/.test(passwordValue) },
    { label: "Number", met: /[0-9]/.test(passwordValue) },
    { label: "Symbol", met: /[^A-Za-z0-9]/.test(passwordValue) },
  ];

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeState.email || otpCode.trim().length !== 6) return;
    setVerifyingOtp(true);
    setResendNotice(null);
    try {
      const res = await verifyAgencySignupOtpAction(activeState.email, otpCode.trim());
      if (res.success) {
        setOtpState(res);
      } else {
        setOtpState({
          ...res,
          requiresVerification: true,
          email: activeState.email,
        });
      }
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleResendOtp = async () => {
    if (!activeState.email || resendingOtp) return;
    setResendingOtp(true);
    setResendNotice(null);
    try {
      const res = await resendSignupOtpAction(activeState.email);
      if (res.error) {
        setOtpState({
          requiresVerification: true,
          email: activeState.email,
          error: res.error,
        });
      } else {
        setOtpState({
          requiresVerification: true,
          email: activeState.email,
        });
        setResendNotice("A fresh 6-digit verification code has been sent to your email.");
      }
    } finally {
      setResendingOtp(false);
    }
  };

  // ── 1. Trial Activated Success View ──
  if (activeState.success) {
    return (
      <div className="space-y-5 text-center py-2">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="w-7 h-7" />
        </div>

        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold uppercase tracking-wide">
            <Sparkles className="w-3.5 h-3.5" />
            14-Day Trial Activated
          </div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
            Welcome to GasAgency Pro!
          </h2>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Your agency workspace is verified and ready. You can now access the admin dashboard.
          </p>
        </div>

        <button
          type="button"
          onClick={() => router.push("/admin")}
          className="w-full py-3.5 px-6 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-semibold text-[14.5px] shadow-lg shadow-blue-600/25 flex items-center justify-center gap-2 transition-all cursor-pointer"
        >
          Go to Admin Dashboard
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  // ── 2. 6-Digit Email OTP Verification View ──
  if (activeState.requiresVerification && activeState.email) {
    return (
      <form onSubmit={handleVerifyOtp} className="space-y-4">
        <div className="rounded-2xl bg-[#F1F5F9] dark:bg-slate-800/80 p-4 flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-slate-900 dark:text-white">
              Verify your email address
            </p>
            <p className="text-[12px] text-slate-500 dark:text-slate-400 mt-0.5 break-all">
              We sent a 6-digit verification code to{" "}
              <span className="font-semibold text-blue-600 dark:text-blue-400">
                {activeState.email}
              </span>
            </p>
          </div>
        </div>

        {activeState.error && (
          <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 px-4 py-3 flex items-start gap-2.5 text-[12.5px] text-rose-700 dark:text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{activeState.error}</span>
          </div>
        )}

        {resendNotice && !activeState.error && (
          <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-4 py-3 flex items-start gap-2.5 text-[12.5px] text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{resendNotice}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="signup-otp"
            className="block text-[11.5px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400 pl-2"
          >
            6-Digit Verification Code
          </label>
          <div className="relative">
            <Hash className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="signup-otp"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="Enter 6-digit OTP"
              required
              autoFocus
              className={`${INPUT_CLASS} tracking-[0.28em] font-bold text-center pr-11`}
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={verifyingOtp || otpCode.length !== 6}
          className="w-full py-3.5 px-6 rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-[14.5px] shadow-lg shadow-blue-600/25 flex items-center justify-center gap-2 transition-all cursor-pointer"
        >
          {verifyingOtp ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Verifying OTP...
            </>
          ) : (
            <>
              Verify & Activate Agency
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>

        <div className="flex items-center justify-between pt-1 text-[12.5px]">
          <button
            type="button"
            onClick={handleResendOtp}
            disabled={resendingOtp}
            className="inline-flex items-center gap-1.5 font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${resendingOtp ? "animate-spin" : ""}`} />
            {resendingOtp ? "Sending code..." : "Resend OTP"}
          </button>

          <Link
            href="/login"
            className="font-bold text-blue-600 dark:text-blue-400 hover:underline"
          >
            Back to Sign In
          </Link>
        </div>
      </form>
    );
  }

  // ── 3. Main Agency Registration Form ──
  return (
    <form action={formAction} className="space-y-4">
      {activeState.error && (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 px-4 py-3 flex items-start gap-2.5 text-[12.5px] text-rose-700 dark:text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{activeState.error}</span>
        </div>
      )}

      {/* Agency Details */}
      <div className="space-y-2.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 pl-2">
          Agency Details
        </p>

        <div className="relative">
          <Building2 className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            name="agencyName"
            type="text"
            required
            placeholder="Gas Agency Name (e.g. Sharma Indane)"
            className={INPUT_CLASS}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="relative">
            <Flame className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              name="oilCompany"
              required
              defaultValue="Indane"
              aria-label="Oil Company"
              className={`${INPUT_CLASS} appearance-none cursor-pointer pr-8`}
            >
              <option value="Indane">Indane</option>
              <option value="Bharat Gas">Bharat Gas</option>
              <option value="HP Gas">HP Gas</option>
              <option value="Private LPG">Private LPG</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div className="relative">
            <Hash className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              name="distributorCode"
              type="text"
              placeholder="Distributor Code (Optional)"
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="relative">
            <MapPin className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              name="city"
              type="text"
              required
              placeholder="City"
              className={INPUT_CLASS}
            />
          </div>

          <div className="relative">
            <MapPin className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              name="state"
              type="text"
              required
              placeholder="State"
              className={INPUT_CLASS}
            />
          </div>
        </div>
      </div>

      {/* Owner & Login Credentials */}
      <div className="space-y-2.5 pt-1">
        <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 pl-2">
          Admin Account
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="relative">
            <User className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              name="ownerName"
              type="text"
              required
              placeholder="Owner Full Name"
              className={INPUT_CLASS}
            />
          </div>

          <div className="relative">
            <Phone className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              name="phone"
              type="tel"
              required
              maxLength={10}
              inputMode="numeric"
              placeholder="10-digit Mobile"
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div className="relative">
          <Mail className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="Owner Email Address"
            className={INPUT_CLASS}
          />
        </div>

        <div className="space-y-2">
          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              name="password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="new-password"
              value={passwordValue}
              onChange={(e) => setPasswordValue(e.target.value)}
              placeholder="Create Strong Password"
              className={`${INPUT_CLASS} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 p-1 cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {passwordValue.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-1">
              {passwordRules.map((rule) => (
                <span
                  key={rule.label}
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold transition-colors ${
                    rule.met
                      ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60"
                      : "bg-[#F1F5F9] dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      rule.met ? "bg-emerald-500" : "bg-slate-400"
                    }`}
                  />
                  {rule.label}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Cloudflare Turnstile */}
      <div className="pt-1">
        <TurnstileWidget className="flex justify-center" />
      </div>

      {/* Primary Pill CTA */}
      <button
        type="submit"
        disabled={isPending}
        className="w-full py-3.5 px-6 rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-[15px] shadow-lg shadow-blue-600/25 flex items-center justify-center gap-2 transition-all cursor-pointer"
      >
        {isPending ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Creating Agency...
          </>
        ) : (
          "Sign Up"
        )}
      </button>

      {/* Bottom Sign-In Link */}
      <p className="text-center text-[13px] text-slate-500 dark:text-slate-400 pt-1">
        Already have account?{" "}
        <Link
          href="/login"
          className="font-bold text-blue-600 dark:text-blue-400 hover:underline"
        >
          Sign In
        </Link>
      </p>
    </form>
  );
}
