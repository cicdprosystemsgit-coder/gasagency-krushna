"use client";

import { useActionState } from "react";
import { submitDemoRequest, DemoState } from "@/app/actions/demo";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import { CheckCircle2, Loader2, Phone, Mail, User } from "lucide-react";

const initial: DemoState = {};

export default function BookDemoForm() {
  const [state, action, pending] = useActionState(submitDemoRequest, initial);

  if (state.success) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-10 text-center">
        <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-950/60 flex items-center justify-center">
          <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
        </div>
        <h3 className="text-[20px] font-bold text-slate-900 dark:text-white">
          Request received!
        </h3>
        <p className="text-[15px] text-slate-500 dark:text-slate-400 max-w-xs leading-relaxed">
          Our team will contact you within{" "}
          <span className="font-semibold text-blue-600 dark:text-blue-400">48 hours</span> to
          schedule your demo.
        </p>
        <p className="text-[12px] text-slate-400 dark:text-slate-500">
          Check your email for a confirmation.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      {/* Name */}
      <div>
        <label className="block text-[12px] font-semibold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wide">
          Your Name
        </label>
        <div className="relative">
          <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            name="name"
            type="text"
            placeholder="Rajesh Kumar"
            required
            suppressHydrationWarning
            className="w-full pl-10 pr-4 py-2.5 bg-[#F1F5F9] dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-xl text-[14px] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition"
          />
        </div>
      </div>

      {/* Phone */}
      <div>
        <label className="block text-[12px] font-semibold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wide">
          Mobile Number
        </label>
        <div className="relative">
          <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            name="phone"
            type="tel"
            placeholder="9876543210"
            required
            maxLength={13}
            suppressHydrationWarning
            className="w-full pl-10 pr-4 py-2.5 bg-[#F1F5F9] dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-xl text-[14px] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition"
          />
        </div>
      </div>

      {/* Email */}
      <div>
        <label className="block text-[12px] font-semibold text-slate-700 dark:text-slate-300 mb-1.5 uppercase tracking-wide">
          Email Address
        </label>
        <div className="relative">
          <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            name="email"
            type="email"
            placeholder="rajesh@youragency.com"
            required
            suppressHydrationWarning
            className="w-full pl-10 pr-4 py-2.5 bg-[#F1F5F9] dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-xl text-[14px] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition"
          />
        </div>
      </div>

      {state.error && (
        <p className="text-[13px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl px-3 py-2">
          {state.error}
        </p>
      )}

      <TurnstileWidget className="flex justify-center" />

      <button
        type="submit"
        disabled={pending}
        suppressHydrationWarning
        className="mt-1 flex items-center justify-center gap-2 w-full py-3 bg-blue-600 text-white text-[14px] font-semibold rounded-full hover:bg-blue-700 disabled:opacity-70 disabled:cursor-not-allowed transition-colors shadow-lg shadow-blue-600/25 cursor-pointer"
      >
        {pending ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" /> Submitting...
          </>
        ) : (
          "Book a Free Demo"
        )}
      </button>

      <p className="text-center text-[11px] text-slate-400 dark:text-slate-500">
        No credit card required. Our team contacts you within 48 hours.
      </p>
    </form>
  );
}
