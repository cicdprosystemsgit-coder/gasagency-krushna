"use client";

import { useActionState, useState, useTransition, useEffect } from "react";
import { loginAction, loginWithPinAction, verify2FALogin, cancel2FALoginAction } from "@/app/actions/auth";
import {
  Flame,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  ArrowLeft,
  AlertCircle,
  Smartphone,
  KeyRound,
  Hash,
  User,
  Lock,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { AuthHeroIllustration } from "@/components/auth/AuthHeroIllustration";
import { AuthWebShowcase, AuthCircularGallery } from "@/components/auth/AuthWebShowcase";

interface LoginFormProps {
  agencyName?: string | null;
  logoBase64?: string | null;
  themeColor?: string;
}

export function LoginForm({
  agencyName,
  logoBase64,
  themeColor = "#2563eb",
}: LoginFormProps) {
  const [loginState, loginActionFn, loginPending] = useActionState(loginAction, {});
  const [pinState, pinActionFn, pinPending] = useActionState(loginWithPinAction, {});
  const [twoFAState, twoFAActionFn, twoFAPending] = useActionState(verify2FALogin, {});

  const [loginMethod, setLoginMethod] = useState<"password" | "pin">("password");
  const [showPwd, setShowPwd] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [pinValue, setPinValue] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [useBackup, setUseBackup] = useState(false);
  const [isCancelling2FA, startCancelTransition] = useTransition();
  const [cancelled2FA, setCancelled2FA] = useState(false);
  const [savedEmail, setSavedEmail] = useState("");
  const [isAutoLoggingIn, setIsAutoLoggingIn] = useState(false);
  const t = useTranslations("login");

  useEffect(() => {
    try {
      Promise.resolve().then(() => {
        try {
          const remembered = localStorage.getItem("last_active_email");
          if (remembered) setSavedEmail(remembered);
        } catch {
          // Ignore storage errors
        }
      });

      // Check active session via POST using server-side httpOnly last_active_email cookie (V44)
      fetch("/api/auth/auto-login", { method: "POST" })
        .then((res) => res.json())
        .then((data) => {
          if (data?.directLogin && data?.dashboard) {
            setSavedEmail(data.email || "");
            setIsAutoLoggingIn(true);
            window.location.href = data.dashboard;
          }
        })
        .catch(() => {});
    } catch {
      // Ignore client errors
    }
  }, []);

  const requires2FA =
    (loginState.requires2FA || pinState.requires2FA || Boolean(twoFAState.error && twoFAState.email)) &&
    !cancelled2FA;
  const targetEmail = twoFAState.email || loginState.email || pinState.email || "";

  const activeError = loginMethod === "password" ? loginState.error : pinState.error;
  const ctaColor = themeColor || "#2563EB";

  const handleCancel2FA = () => {
    startCancelTransition(async () => {
      await cancel2FALoginAction();
      setCancelled2FA(true);
      window.location.reload();
    });
  };

  const handlePasswordSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    const fd = new FormData(e.currentTarget);
    const emailVal = fd.get("email") as string;
    try {
      if (rememberMe && emailVal) {
        localStorage.setItem("last_active_email", emailVal.toLowerCase().trim());
      } else if (!rememberMe) {
        localStorage.removeItem("last_active_email");
      }
    } catch {}
  };

  const handlePinSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    const fd = new FormData(e.currentTarget);
    const idVal = fd.get("identifier") as string;
    try {
      if (rememberMe && idVal && idVal.includes("@")) {
        localStorage.setItem("last_active_email", idVal.toLowerCase().trim());
      } else if (!rememberMe) {
        localStorage.removeItem("last_active_email");
      }
    } catch {}
  };

  if (isAutoLoggingIn) {
    return (
      <div
        className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#070B19] p-6 relative overflow-hidden"
        style={{
          paddingTop: "calc(1.5rem + var(--safe-area-top, 0px))",
          paddingBottom: "calc(1.5rem + var(--safe-area-bottom, 0px))",
        }}
      >
        <div className="relative z-10 text-center space-y-4 max-w-sm w-full rounded-[28px] bg-white dark:bg-[#0F172A] p-8 shadow-[0_24px_60px_-15px_rgba(37,99,235,0.16)] border border-slate-200/80 dark:border-slate-800">
          <div
            className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center text-white shadow-lg shadow-blue-600/25 animate-pulse"
            style={{ backgroundColor: ctaColor }}
          >
            <ShieldCheck className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Active 6-Hour Session Found</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Directly signing you in as{" "}
              <span className="font-mono text-blue-600 dark:text-blue-400 font-semibold">{savedEmail}</span>...
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 text-xs text-blue-600 dark:text-blue-400 font-medium">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Rolling session forward for next 6 hours...</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#060B16] text-slate-900 dark:text-slate-100 lg:grid lg:grid-cols-12">
      {/* ── LEFT 7 COLS: Full-bleed Architectural Visual Studio Stage (Desktop) ── */}
      <aside className="hidden lg:block lg:col-span-7 relative overflow-hidden bg-[#EFF5FF] dark:bg-[#0B1222] border-r border-slate-200/80 dark:border-slate-800">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-32 -left-24 w-[540px] h-[540px] rounded-full bg-blue-500/10 dark:bg-blue-500/15 blur-3xl" />
          <div
            className="absolute inset-0 opacity-[0.45] dark:opacity-[0.15]"
            style={{
              backgroundImage:
                "radial-gradient(circle at 1px 1px, rgba(148,163,184,0.35) 1px, transparent 0)",
              backgroundSize: "24px 24px",
            }}
          />
        </div>

        <div className="relative z-10 h-full">
          <AuthWebShowcase
            variant={requires2FA ? "2fa" : "login"}
            badge={requires2FA ? "Two-step verification" : "Operations Suite"}
            headline={
              requires2FA
                ? "Verify your identity to continue"
                : "Control every cylinder, dispatch, and daily tally."
            }
            description={
              requires2FA
                ? "Enter your 6-digit authenticator code or emergency backup code to unlock your agency workspace."
                : "From morning plant receipts to driver runsheets, GST billing, and evening cash close—every ledger stays balanced automatically."
            }
            agencyName={agencyName}
            logoBase64={logoBase64}
          />
        </div>
      </aside>

      {/* ── RIGHT 5 COLS: Dedicated Pure Sign-In Workspace ── */}
      <div
        className="lg:col-span-5 min-h-screen flex flex-col justify-between bg-[#F8FAFC] lg:bg-white dark:bg-[#060B16] px-4 sm:px-8 lg:px-10"
        style={{
          paddingTop: "calc(1rem + var(--safe-area-top, 0px))",
          paddingBottom: "calc(1.25rem + var(--safe-area-bottom, 0px))",
        }}
      >
        {/* Top Utility Navigation Row */}
        <header className="relative z-50 w-full max-w-[480px] lg:max-w-[410px] mx-auto flex items-center justify-end py-2">
          <LanguageSwitcher />
        </header>

        {/* Centered Form Block */}
        <main className="relative z-10 w-full max-w-[480px] lg:max-w-[390px] mx-auto my-auto py-3">
          <div className="rounded-3xl bg-white dark:bg-[#0D1526] lg:rounded-none lg:bg-transparent lg:dark:bg-transparent border border-slate-200/90 dark:border-slate-800 lg:border-0 shadow-[0_20px_50px_-15px_rgba(15,23,42,0.08)] lg:shadow-none px-3.5 sm:px-6 lg:px-0 pt-4 pb-5 lg:py-0">
            {/* Mobile Brand Lockup */}
            <div className="flex items-center justify-between mb-3.5 lg:hidden">
              <Link href="/" className="inline-flex items-center gap-2 group">
                {logoBase64 ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={logoBase64}
                    alt={agencyName ?? "GasAgency"}
                    className="h-7 w-auto object-contain"
                  />
                ) : (
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-white shadow-xs"
                    style={{ backgroundColor: ctaColor }}
                  >
                    <Flame className="w-4 h-4 text-orange-300" />
                  </div>
                )}
                <span className="font-bold text-sm tracking-tight text-slate-900 dark:text-white">
                  {agencyName ?? "GasAgency"} Pro
                </span>
              </Link>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Agency Portal
              </span>
            </div>

            {/* Mobile-only Circular Scrolling Workflow Showcase */}
            {requires2FA ? (
              <div className="mb-4 lg:hidden">
                <AuthHeroIllustration variant="2fa" className="w-48 h-auto mx-auto select-none" />
              </div>
            ) : (
              <div className="mb-5 lg:hidden">
                <AuthCircularGallery compact />
              </div>
            )}

          {/* ── Step 1: Standard Password or Quick PIN Login ── */}
          {!requires2FA && (
            <>
              <div className="mb-4">
                <h1 className="text-[24px] sm:text-[26px] font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                  {t("title")}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {loginMethod === "password"
                    ? t("desc")
                    : "Sign in with your mobile or email and 4–6 digit PIN."}
                </p>
              </div>

              {/* Clean Segmented Toggle */}
              <div className="grid grid-cols-2 p-1 rounded-xl bg-[#F1F5F9] dark:bg-slate-800/80 mb-4 text-xs font-semibold border border-slate-200/60 dark:border-slate-700/60">
                <button
                  type="button"
                  onClick={() => setLoginMethod("password")}
                  className={`py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    loginMethod === "password"
                      ? "bg-white dark:bg-[#0D1526] text-blue-600 dark:text-blue-400 shadow-2xs"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Password</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLoginMethod("pin")}
                  className={`py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    loginMethod === "pin"
                      ? "bg-white dark:bg-[#0D1526] text-blue-600 dark:text-blue-400 shadow-2xs"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  <Hash className="w-3.5 h-3.5" />
                  <span>Fast PIN</span>
                </button>
              </div>

              {activeError && (
                <div className="flex items-start gap-2 p-3 rounded-xl mb-4 text-xs bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <span className="font-medium leading-relaxed">{activeError}</span>
                </div>
              )}

              {/* ── Method A: Email + Password ── */}
              {loginMethod === "password" ? (
                <form
                  key="form-password-login"
                  onSubmit={handlePasswordSubmit}
                  action={loginActionFn}
                  className="space-y-3.5"
                >
                  <div className="relative">
                    <label htmlFor="email" className="sr-only">
                      {t("emailLabel")}
                    </label>
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      key="input-password-email"
                      id="email"
                      name="email"
                      type="email"
                      required
                      defaultValue={savedEmail}
                      autoComplete="email"
                      placeholder={t("emailLabel")}
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F1F5F9] dark:bg-slate-800/90 text-sm text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200/70 dark:border-slate-700/70 focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition"
                    />
                  </div>

                  <div className="relative">
                    <label htmlFor="password" className="sr-only">
                      {t("passwordLabel")}
                    </label>
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      key="input-password-secret"
                      id="password"
                      name="password"
                      type={showPwd ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      placeholder={t("passwordLabel")}
                      className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-[#F1F5F9] dark:bg-slate-800/90 text-sm text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200/70 dark:border-slate-700/70 focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd(!showPwd)}
                      tabIndex={-1}
                      aria-label={showPwd ? "Hide password" : "Show password"}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* Remember me toggle row */}
                  <div className="flex items-center justify-between px-0.5 pt-0.5">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Remember me next time
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={rememberMe}
                      aria-label="Remember me next time"
                      onClick={() => setRememberMe((v) => !v)}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                        rememberMe ? "bg-blue-600" : "bg-slate-300 dark:bg-slate-700"
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                          rememberMe ? "translate-x-4.5" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={loginPending}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl text-white font-semibold text-sm shadow-md shadow-blue-600/20 hover:brightness-110 active:scale-[0.99] disabled:opacity-70 transition-all mt-1 cursor-pointer"
                    style={{ backgroundColor: ctaColor }}
                  >
                    {loginPending ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{t("signingIn")}</span>
                      </>
                    ) : (
                      <span>{t("signInBtn")}</span>
                    )}
                  </button>
                </form>
              ) : (
                /* ── Method B: Identifier + PIN ── */
                <form
                  key="form-pin-login"
                  onSubmit={handlePinSubmit}
                  action={pinActionFn}
                  className="space-y-3.5 animate-in fade-in-50 duration-150"
                >
                  <div className="relative">
                    <label htmlFor="identifier" className="sr-only">
                      Mobile Number or Email
                    </label>
                    <Smartphone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      key="input-pin-identifier"
                      id="identifier"
                      name="identifier"
                      type="text"
                      required
                      defaultValue={savedEmail}
                      autoComplete="username"
                      placeholder="Mobile Number or Email"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F1F5F9] dark:bg-slate-800/90 text-sm text-slate-900 dark:text-white placeholder-slate-400 border border-slate-200/70 dark:border-slate-700/70 focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition"
                    />
                  </div>

                  <div className="relative">
                    <label htmlFor="pin" className="sr-only">
                      Security PIN
                    </label>
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      key="input-pin-val"
                      id="pin"
                      name="pin"
                      type={showPin ? "text" : "password"}
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      required
                      value={pinValue}
                      onChange={(e) => setPinValue(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="4–6 Digit Security PIN"
                      className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-[#F1F5F9] dark:bg-slate-800/90 text-sm text-slate-900 dark:text-white placeholder-slate-400 font-mono tracking-[0.25em] font-bold border border-slate-200/70 dark:border-slate-700/70 focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin(!showPin)}
                      tabIndex={-1}
                      aria-label={showPin ? "Hide PIN" : "Show PIN"}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="flex items-center justify-between px-0.5 pt-0.5">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Remember me next time
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={rememberMe}
                      aria-label="Remember me next time"
                      onClick={() => setRememberMe((v) => !v)}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                        rememberMe ? "bg-blue-600" : "bg-slate-300 dark:bg-slate-700"
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                          rememberMe ? "translate-x-4.5" : "translate-x-1"
                        }`}
                      />
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={pinPending || pinValue.length < 4}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl text-white font-semibold text-sm shadow-md shadow-blue-600/20 hover:brightness-110 active:scale-[0.99] disabled:opacity-60 transition-all mt-1 cursor-pointer"
                    style={{ backgroundColor: ctaColor }}
                  >
                    {pinPending ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Verifying PIN...</span>
                      </>
                    ) : (
                      <span>Sign in with PIN</span>
                    )}
                  </button>
                </form>
              )}

              {/* Footer Book Free Demo CTA inside card */}
              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2 text-center">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Setting up a new gas distribution agency?
                </p>
                <Link
                  href="/signup"
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/50 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60 font-semibold text-xs transition-all"
                >
                  Book a free demo
                </Link>
              </div>
            </>
          )}

          {/* ── Step 2: Dedicated MFA (2FA) Verification Screen ── */}
          {requires2FA && (
            <div className="space-y-4 animate-in fade-in-50 duration-200">
              <div className="text-center space-y-1.5">
                <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Two-Step Verification
                </h1>
                {targetEmail ? (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F1F5F9] dark:bg-slate-800 text-[11px] font-mono text-blue-700 dark:text-blue-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    {targetEmail}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Additional security verification required
                  </p>
                )}
              </div>

              <div className="p-3.5 bg-[#F1F5F9] dark:bg-slate-800/80 rounded-2xl text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {useBackup ? (
                  <div className="flex items-start gap-2">
                    <KeyRound className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <span>
                      Enter one of your 8-character emergency backup codes (e.g.{" "}
                      <code className="font-mono font-semibold">ABCD-1234</code>).
                    </span>
                  </div>
                ) : (
                  <div className="flex items-start gap-2">
                    <Smartphone className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    <span>
                      Open <strong>Google Authenticator</strong> or{" "}
                      <strong>Microsoft Authenticator</strong> and enter the 6-digit code.
                    </span>
                  </div>
                )}
              </div>

              {twoFAState.error && (
                <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-200 text-xs space-y-1">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <span className="font-semibold">{twoFAState.error}</span>
                  </div>
                  {!useBackup && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-300 pl-6">
                      Hint: Ensure your phone&apos;s Date &amp; Time settings are set to &quot;Automatic&quot; (network-provided).
                    </p>
                  )}
                </div>
              )}

              <form key="form-twofa-verification" action={twoFAActionFn} className="space-y-4">
                <input
                  key="input-twofa-backup-hidden"
                  type="hidden"
                  name="useBackup"
                  value={useBackup ? "true" : "false"}
                />
                <div>
                  <label
                    htmlFor="token"
                    className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5 text-center"
                  >
                    {useBackup ? "Emergency Backup Code" : "6-Digit Authenticator Code"}
                  </label>
                  <input
                    key={`input-twofa-token-${useBackup ? "backup" : "otp"}`}
                    id="token"
                    name="token"
                    type="text"
                    required
                    autoFocus
                    autoComplete="one-time-code"
                    inputMode={useBackup ? "text" : "numeric"}
                    placeholder={useBackup ? "XXXX-XXXX" : "000000"}
                    maxLength={useBackup ? 9 : 6}
                    className="w-full py-3 px-4 rounded-xl bg-[#F1F5F9] dark:bg-slate-800/90 text-slate-900 dark:text-white text-center font-mono font-bold tracking-[0.3em] text-2xl border border-slate-200/70 dark:border-slate-700/70 focus:border-blue-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none transition"
                  />
                </div>

                <button
                  type="submit"
                  disabled={twoFAPending || isCancelling2FA}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl text-white font-semibold text-sm shadow-md shadow-blue-600/20 hover:brightness-110 disabled:opacity-70 transition-all cursor-pointer"
                  style={{ backgroundColor: ctaColor }}
                >
                  {twoFAPending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Verifying Code...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>Verify &amp; Enter Dashboard</span>
                    </>
                  )}
                </button>
              </form>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 text-center">
                <button
                  type="button"
                  onClick={() => setUseBackup(!useBackup)}
                  className="text-xs text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {useBackup ? (
                    <>
                      <Smartphone className="w-3.5 h-3.5" />
                      Switch to Google Authenticator Code
                    </>
                  ) : (
                    <>
                      <KeyRound className="w-3.5 h-3.5 text-amber-500" />
                      Lost access to your phone? Use a backup code
                    </>
                  )}
                </button>

                <div>
                  <button
                    type="button"
                    onClick={handleCancel2FA}
                    disabled={isCancelling2FA}
                    className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors inline-flex items-center gap-1 cursor-pointer"
                  >
                    {isCancelling2FA ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <ArrowLeft className="w-3 h-3" />
                    )}
                    Cancel and sign in as another user
                  </button>
                </div>
              </div>
            </div>
          )}
          </div>
        </main>

        {/* Footer Copyright */}
        <footer className="relative z-10 text-center text-[11px] text-slate-500 dark:text-slate-400 pt-2">
          © {new Date().getFullYear()} All Copyright and Rights Reserved by{" "}
          <a
            href="https://www.cicdtech.in/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            CICD Tech
          </a>
        </footer>
      </div>
    </div>
  );
}
