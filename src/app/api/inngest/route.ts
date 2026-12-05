import { serve } from "inngest/next";
import { NextRequest, NextResponse } from "next/server";
import { inngest } from "@/inngest/client";
import { functions } from "@/inngest/functions";
import { logger } from "@/lib/logger";

const handler = serve({
  client: inngest,
  functions,
});

function assertProductionInngestConfig(): string | null {
  if (process.env.NODE_ENV !== "production") return null;
  if (process.env.INNGEST_DEV) {
    return "INNGEST_DEV must not be set in production";
  }
  if (!process.env.INNGEST_SIGNING_KEY?.trim() || !process.env.INNGEST_EVENT_KEY?.trim()) {
    return "INNGEST_SIGNING_KEY and INNGEST_EVENT_KEY must be configured in production";
  }
  return null;
}

function withInngestGuard(fn: (req: NextRequest, ctx: unknown) => Promise<Response>) {
  return async (req: NextRequest, ctx: unknown) => {
    const err = assertProductionInngestConfig();
    if (err) {
      logger.error("Inngest configuration error", { error: err });
      return NextResponse.json({ error: "Inngest not configured cleanly for production" }, { status: 500 });
    }
    return fn(req, ctx);
  };
}

export const GET = withInngestGuard(handler.GET);
export const POST = withInngestGuard(handler.POST);
export const PUT = withInngestGuard(handler.PUT);
