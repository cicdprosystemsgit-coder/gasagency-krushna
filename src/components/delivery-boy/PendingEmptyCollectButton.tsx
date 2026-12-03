"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { collectPendingEmptyCylinder } from "@/app/actions/deliveries";

export function PendingEmptyCollectButton({
  deliveryId,
  customerName,
  pendingEmptyQty,
}: {
  deliveryId: string;
  customerName: string;
  pendingEmptyQty: number;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [qty, setQty] = useState(pendingEmptyQty);

  if (pendingEmptyQty <= 0) return null;

  const handleCollect = () => {
    const collectCount = Math.max(1, Math.min(pendingEmptyQty, Number(qty) || 1));
    startTransition(async () => {
      const res = await collectPendingEmptyCylinder({
        deliveryId,
        collectedQty: collectCount,
      });
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `Collected ${collectCount} empty cylinder${collectCount > 1 ? "s" : ""} from ${customerName}`
      );
      router.refresh();
    });
  };

  return (
    <div className="inline-flex items-center gap-1.5">
      {pendingEmptyQty > 1 && (
        <input
          type="number"
          min={1}
          max={pendingEmptyQty}
          value={qty}
          onChange={(e) =>
            setQty(Math.max(1, Math.min(pendingEmptyQty, parseInt(e.target.value, 10) || 1)))
          }
          className="w-12 px-1.5 py-1 text-xs font-bold text-center border border-amber-300 rounded-lg bg-white text-zinc-900"
          aria-label="Empty quantity collected"
        />
      )}
      <button
        type="button"
        onClick={handleCollect}
        disabled={isPending}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-2xs disabled:opacity-50 cursor-pointer transition"
      >
        {isPending ? (
          <Loader2 className="w-3 h-3 animate-spin" />
        ) : pendingEmptyQty === 1 ? (
          <CheckCircle2 className="w-3 h-3" />
        ) : (
          <RotateCcw className="w-3 h-3" />
        )}
        <span>{isPending ? "Saving..." : "Collect Empty"}</span>
      </button>
    </div>
  );
}

