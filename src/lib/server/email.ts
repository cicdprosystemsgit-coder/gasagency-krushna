import { logger } from "@/lib/logger";

export interface SendEmailParams {
  to: string | string[];
  subject: string;
  html: string;
  devLabel?: string;
}

/**
 * Shared Resend email helper. Never exposes sensitive tokens or OTPs in
 * API responses or persistent logs.
 */
export async function sendEmail({
  to,
  subject,
  html,
  devLabel,
}: SendEmailParams): Promise<{ delivered: boolean; error?: string }> {
  const recipients = (Array.isArray(to) ? to : [to]).map((e) => e.trim()).filter(Boolean);
  if (recipients.length === 0) {
    return { delivered: false, error: "No recipient email addresses" };
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() || "GasAgency <onboarding@resend.dev>";

  if (!apiKey) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`[DEV EMAIL${devLabel ? `:${devLabel}` : ""}] To: ${recipients.join(", ")} | Subject: ${subject}`);
      return { delivered: true };
    }
    logger.error("RESEND_API_KEY is not configured; cannot send email", {
      recipientCount: recipients.length,
    });
    return {
      delivered: false,
      error: "Email delivery service is not configured. Please contact support.",
    };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: recipients,
        subject,
        html,
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      logger.error("Resend email delivery failed", { status: res.status });
      return { delivered: false, error: "Could not send email. Please try again." };
    }

    return { delivered: true };
  } catch (err) {
    logger.error("Resend email request threw", {
      error: err instanceof Error ? err.message : String(err),
    });
    return { delivered: false, error: "Email delivery failed. Please try again." };
  }
}

export interface SendSignupOtpParams {
  to: string;
  agencyName: string;
  otp: string;
}

/** Sends a 6-digit agency signup verification OTP via Resend when configured. */
export async function sendSignupOtpEmail({
  to,
  agencyName,
  otp,
}: SendSignupOtpParams): Promise<{ delivered: boolean; error?: string }> {
  if (!process.env.RESEND_API_KEY?.trim() && process.env.NODE_ENV !== "production") {
    console.info(`[DEV SIGNUP OTP] To: ${to} | Agency: ${agencyName} | Code: ${otp}`);
    return { delivered: true };
  }

  const safeAgency = agencyName.replace(/[<>&"']/g, "");
  return sendEmail({
    to,
    subject: `Verify your GasAgency account (${safeAgency})`,
    html: `
      <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;">
        <h2 style="margin:0 0 12px;">Verify your agency email</h2>
        <p style="color:#3f3f46;line-height:1.5;">
          Use the 6-digit verification code below to activate <strong>${safeAgency}</strong>.
          This code expires in 15 minutes.
        </p>
        <div style="font-size:28px;font-weight:700;letter-spacing:6px;padding:16px 20px;background:#f4f4f5;border-radius:10px;text-align:center;margin:20px 0;">
          ${otp}
        </div>
        <p style="color:#71717a;font-size:12px;">
          If you did not request this signup, you can safely ignore this email.
        </p>
      </div>
    `,
    devLabel: "SIGNUP_OTP",
  });
}
