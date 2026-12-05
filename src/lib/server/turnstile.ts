import { logger } from "@/lib/logger";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export function isTurnstileConfigured(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY?.trim());
}

/**
 * Verifies a Cloudflare Turnstile response token.
 * Fails closed whenever TURNSTILE_SECRET_KEY is configured, and always in production.
 * Only outside production (local dev / CI) does an unset key skip verification, so
 * environments without Cloudflare keys remain functional.
 */
export async function verifyTurnstileToken(
  token: string | null | undefined,
  remoteIp?: string | null
): Promise<{ ok: boolean; error?: string }> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    // M6: never fail open in production; a missing key would silently remove the bot
    // protection from signup, demo requests and the customer portal.
    if (process.env.NODE_ENV === "production") {
      logger.error("TURNSTILE_SECRET_KEY is not configured in production; rejecting public form submission");
      return { ok: false, error: "Verification is temporarily unavailable. Please try again later." };
    }
    return { ok: true };
  }

  const trimmedToken = typeof token === "string" ? token.trim() : "";
  if (!trimmedToken) {
    return { ok: false, error: "Please complete the CAPTCHA verification." };
  }

  try {
    const body = new URLSearchParams({
      secret,
      response: trimmedToken,
    });
    if (remoteIp && remoteIp !== "unknown") {
      body.set("remoteip", remoteIp);
    }

    const res = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      logger.warn("Turnstile siteverify returned non-OK HTTP status", { status: res.status });
      return { ok: false, error: "CAPTCHA verification service unavailable. Please try again." };
    }

    const data = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
    if (!data?.success) {
      logger.warn("Turnstile verification rejected", {
        errorCodes: data?.["error-codes"] ?? [],
      });
      return { ok: false, error: "CAPTCHA verification failed. Please try again." };
    }

    return { ok: true };
  } catch (err) {
    logger.warn("Turnstile verification request failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return { ok: false, error: "CAPTCHA verification timed out. Please try again." };
  }
}
