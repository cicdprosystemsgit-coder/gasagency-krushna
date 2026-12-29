"use client";

import { useState } from "react";
import { WifiOff, RefreshCw } from "lucide-react";

export default function OfflinePage() {
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");

  function handleRetry() {
    setChecking(true);
    setMessage("");
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setTimeout(() => {
        setChecking(false);
        setMessage("Still offline. Please check your mobile data or Wi-Fi.");
      }, 400);
      return;
    }
    window.location.href = "/";
  }

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-7 text-center shadow-2xl space-y-5">
        <div className="w-16 h-16 mx-auto rounded-full bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
          <WifiOff className="w-8 h-8" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-bold text-white">No Internet Connection</h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            Could not load GasAgency. Please check your mobile data or Wi-Fi connection and try again.
          </p>
        </div>
        <button
          type="button"
          disabled={checking}
          onClick={handleRetry}
          className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-70 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${checking ? "animate-spin" : ""}`} />
          {checking ? "Checking connection…" : "Retry Connection"}
        </button>
        {message && (
          <p className="text-[11px] text-rose-300">{message}</p>
        )}
      </div>
    </div>
  );
}
