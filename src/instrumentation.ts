export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    if (process.env.INNGEST_DEV) {
      throw new Error("SECURITY CONFIG ERROR: INNGEST_DEV must never be set in production.");
    }
    if (!process.env.INNGEST_SIGNING_KEY?.trim() || !process.env.INNGEST_EVENT_KEY?.trim()) {
      throw new Error(
        "CONFIG ERROR: INNGEST_SIGNING_KEY and INNGEST_EVENT_KEY must be set in production."
      );
    }

    // Encryption keys (docs/DB_ENCRYPTION_PLAN.md): without them no PII can be written or
    // read and no one can log in, so refuse to start rather than fail on every request.
    const { missingRootKeyConfig } = await import("@/lib/server/crypto/root-keys");
    const { readSecret } = await import("@/lib/server/secrets");
    const missingKeys = [
      ...missingRootKeyConfig(),
      ...["PIN_PEPPER", "REFRESH_TOKEN_HMAC_KEY"].filter((k) => !readSecret(k)),
    ];
    if (missingKeys.length > 0) {
      throw new Error(
        `SECURITY CONFIG ERROR: encryption keys missing in production: ${missingKeys.join(", ")} ` +
          "(see docs/KEY_MANAGEMENT_RUNBOOK.md)."
      );
    }

    // M6: public-form protection. These do not stop the whole app from starting (staff
    // must still be able to work), but the features fail closed: Turnstile verification
    // rejects in production without its secret, and signup OTP mail cannot be sent.
    const missing = [
      "TURNSTILE_SECRET_KEY",
      "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
      "RESEND_API_KEY",
      "EMAIL_FROM",
    ].filter((k) => !process.env[k]?.trim());
    if (missing.length > 0) {
      console.error(
        `[SECURITY CONFIG] Missing in production: ${missing.join(", ")}. ` +
          "Signup, demo requests and the customer portal will reject submissions until these are set."
      );
    }
  }
}

