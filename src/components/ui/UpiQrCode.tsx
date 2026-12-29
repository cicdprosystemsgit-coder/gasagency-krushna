"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import QRCode from "qrcode";
import { Check, Copy, ExternalLink, QrCode } from "lucide-react";

interface UpiQrCodeProps {
  upiUri: string;
  upiId: string;
  merchantName: string;
  amount: number;
  txnRef?: string | null;
  size?: number;
  showOpenAppButton?: boolean;
}

export function UpiQrCode({
  upiUri,
  upiId,
  merchantName,
  amount,
  txnRef,
  size = 216,
  showOpenAppButton = false,
}: UpiQrCodeProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(upiUri, {
      width: size * 2,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [upiUri, size]);

  function handleCopyUpi() {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    void navigator.clipboard.writeText(upiId).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }

  return (
    <div className="flex flex-col items-center text-center">
      <div
        className="rounded-xl bg-white p-3 border border-slate-200 shadow-xs flex items-center justify-center"
        style={{ width: size + 24, height: size + 24 }}
      >
        {dataUrl ? (
          <Image
            src={dataUrl}
            alt={`UPI QR for ₹${amount.toFixed(2)}`}
            width={size}
            height={size}
            unoptimized
            className="rounded-md block"
          />
        ) : (
          <div className="flex flex-col items-center justify-center text-slate-400 gap-1.5">
            <QrCode className="w-8 h-8 animate-pulse" />
            <span className="text-[11px]">Generating QR...</span>
          </div>
        )}
      </div>

      <div className="mt-3 space-y-1">
        <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
          ₹{amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </p>
        <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{merchantName}</p>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300">{upiId}</span>
          <button
            type="button"
            onClick={handleCopyUpi}
            title="Copy UPI ID"
            className="text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
          </button>
        </div>
        {txnRef && (
          <p className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
            Ref: {txnRef}
          </p>
        )}
      </div>

      {showOpenAppButton && (
        <a
          href={upiUri}
          className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Open UPI App on This Phone
        </a>
      )}
    </div>
  );
}

