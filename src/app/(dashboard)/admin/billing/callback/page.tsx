import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { verifyCashfreePayment } from "@/app/actions/cashfree";
import { PLANS } from "@/lib/plans";
import Link from "next/link";
import { CheckCircle, XCircle, Clock, ArrowLeft } from "lucide-react";

interface PageProps {
  searchParams: Promise<{ order_id?: string }>;
}

export default async function BillingCallbackPage({ searchParams }: PageProps) {
  const session = await getSession();
  if (!session || !session.agencyId || session.role !== "ADMIN") {
    redirect("/login");
  }

  const { order_id: orderId } = await searchParams;

  if (!orderId) {
    redirect("/admin/billing");
  }

  const result = await verifyCashfreePayment(orderId);

  const isPaid    = "status" in result && result.status === "PAID";
  const isFailed  = "status" in result && (result.status === "FAILED" || result.status === "CANCELLED");
  const isPending = !isPaid && !isFailed;
  const isError   = "error" in result;

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-6 text-center space-y-5">

        {/* Icon */}
        <div className="flex justify-center">
          {isPaid && <CheckCircle className="w-14 h-14 text-emerald-500" />}
          {isFailed && <XCircle className="w-14 h-14 text-rose-500" />}
          {(isPending || isError) && <Clock className="w-14 h-14 text-amber-500" />}
        </div>

        {/* Heading */}
        <div>
          {isPaid && (
            <>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">Payment Successful!</h1>
              <p className="text-slate-500 dark:text-slate-400 mt-1.5 text-xs">
                Your subscription has been activated.{" "}
                {result.alreadyActivated && "(Detected from webhook — already active.)"}
              </p>
            </>
          )}
          {isFailed && (
            <>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">Payment Failed</h1>
              <p className="text-slate-500 dark:text-slate-400 mt-1.5 text-xs">
                The payment was not completed. No charges have been made.
              </p>
            </>
          )}
          {isPending && !isError && (
            <>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">Payment Pending</h1>
              <p className="text-slate-500 dark:text-slate-400 mt-1.5 text-xs">
                Your payment is being processed. Your plan will activate automatically once confirmed.
              </p>
            </>
          )}
          {isError && (
            <>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">Verification Error</h1>
              <p className="text-slate-500 dark:text-slate-400 mt-1.5 text-xs">
                {"error" in result ? result.error : "Could not verify payment status."}
              </p>
            </>
          )}
        </div>

        {/* Order ref */}
        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-md py-2 px-4 inline-block">
          Order: {orderId}
        </p>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-2">
          <Link
            href="/admin/billing"
            className="flex items-center justify-center gap-2 px-4 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Billing
          </Link>
          {isPaid && (
            <Link
              href="/admin"
              className="flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              Go to Dashboard
            </Link>
          )}
          {(isFailed || isError) && (
            <Link
              href="/admin/billing"
              className="flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
            >
              Try Again
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
