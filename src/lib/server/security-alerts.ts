import fs from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { sendEmail } from "@/lib/server/email";

export const REALTIME_SECURITY_EVENTS = new Set<string>([
  "ACCOUNT_LOCKED",
  "CROSS_TENANT_ACCESS",
  "TOKEN_REUSE",
  "PERMISSIONS_CHANGED",
  "IMPERSONATE_AGENCY",
  "SIGNUP_CAP_ALERT",
]);

export const DIGEST_SECURITY_EVENTS = [
  "LOGIN_FAILED",
  "ACCOUNT_LOCKED",
  "CROSS_TENANT_ACCESS",
  "TOKEN_REUSE",
  "PERMISSIONS_CHANGED",
  "ROLE_CHANGED",
  "IMPERSONATE_AGENCY",
  "SIGNUP_CAP_ALERT",
  "REVOKE_SESSIONS",
] as const;

const LOGIN_SPIKE_THRESHOLD = 10;
const SPIKE_WINDOW_MS = 10 * 60_000;
const BACKUP_OVERDUE_SECONDS = 26 * 3600;

function escapeHtml(text: string): string {
  return text.replace(/[<>&"']/g, (ch) => {
    switch (ch) {
      case "<": return "&lt;";
      case ">": return "&gt;";
      case "&": return "&amp;";
      case '"': return "&quot;";
      case "'": return "&#39;";
      default: return ch;
    }
  });
}

async function getSystemAdminEmails(): Promise<string[]> {
  const configured = (process.env.SECURITY_ALERT_EMAIL || "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean);
  if (configured.length > 0) return configured;

  const admins = await prisma.user.findMany({
    where: { role: "SYSTEM_ADMIN", isActive: true },
    select: { email: true },
    take: 10,
  });
  return admins.map((a) => a.email).filter(Boolean);
}

async function sendTelegramAlert(text: string): Promise<boolean> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!botToken || !chatId) return false;

  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: text.slice(0, 4000),
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      logger.warn("Telegram security alert failed", { status: res.status });
      return false;
    }
    return true;
  } catch (err) {
    logger.warn("Telegram alert request threw", {
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

export interface SecurityAlertPayload {
  action: string;
  severity: "HIGH" | "CRITICAL" | "INFO";
  summary: string;
  userId?: string | null;
  agencyId?: string | null;
  ipAddress?: string | null;
  meta?: Record<string, unknown>;
}

/**
 * Dispatches real-time security alerts to SYSTEM_ADMIN via Telegram (when configured)
 * and/or Resend email (when RESEND_API_KEY is configured), and always records a structured log.
 */
export async function dispatchSystemAdminSecurityAlert(
  payload: SecurityAlertPayload
): Promise<{ telegramSent: boolean; emailSent: boolean }> {
  const envUrl = process.env.NEXTAUTH_URL || "unknown-origin";
  logger.warn("system_admin_security_alert", {
    severity: payload.severity,
    action: payload.action,
    summary: payload.summary,
    agencyId: payload.agencyId ?? null,
    ipAddress: payload.ipAddress ?? null,
  });

  const plainLines = [
    `[${payload.severity}] GasAgency Security Alert: ${payload.action}`,
    `Origin: ${envUrl}`,
    `Summary: ${payload.summary}`,
    payload.agencyId ? `Agency ID: ${payload.agencyId}` : null,
    payload.userId ? `User ID: ${payload.userId}` : null,
    payload.ipAddress ? `IP: ${payload.ipAddress}` : null,
    `Time: ${new Date().toISOString()}`,
  ].filter(Boolean);

  const telegramSent = await sendTelegramAlert(plainLines.join("\n"));

  let emailSent = false;
  if (process.env.RESEND_API_KEY?.trim()) {
    const recipients = await getSystemAdminEmails().catch(() => []);
    if (recipients.length > 0) {
      const htmlRows = plainLines
        .map((line) => `<p style="margin:6px 0;color:#27272a;font-size:13px;">${escapeHtml(String(line))}</p>`)
        .join("");
      const res = await sendEmail({
        to: recipients,
        subject: `[${payload.severity}] Security Alert: ${payload.action}`,
        html: `<div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:20px;border:1px solid #e4e4e7;border-radius:10px;">
          <h2 style="margin:0 0 12px;color:#b91c1c;">GasAgency Security Alert</h2>
          ${htmlRows}
        </div>`,
        devLabel: "SEC_ALERT",
      });
      emailSent = res.delivered;
    }
  }

  return { telegramSent, emailSent };
}

/**
 * Evaluates a newly written AuditLog entry and dispatches a real-time alert if it
 * represents a critical security event or a LOGIN_FAILED spike.
 */
export async function evaluateAuditEventForAlert(params: {
  action: string;
  userId: string;
  agencyId?: string | null;
  ipAddress?: string | null;
  entityType: string;
  entityId?: string;
}): Promise<void> {
  if (REALTIME_SECURITY_EVENTS.has(params.action)) {
    const severity =
      params.action === "CROSS_TENANT_ACCESS" || params.action === "TOKEN_REUSE"
        ? "CRITICAL"
        : "HIGH";
    await dispatchSystemAdminSecurityAlert({
      action: params.action,
      severity,
      summary: `${params.action} detected on ${params.entityType}${params.entityId ? ` (${params.entityId})` : ""}`,
      userId: params.userId,
      agencyId: params.agencyId,
      ipAddress: params.ipAddress,
    });
    return;
  }

  if (params.action === "LOGIN_FAILED") {
    const windowStart = new Date(Date.now() - SPIKE_WINDOW_MS);
    const recentFailures = await prisma.auditLog.count({
      where: {
        action: "LOGIN_FAILED",
        createdAt: { gte: windowStart },
        ...(params.ipAddress ? { ipAddress: params.ipAddress } : {}),
      },
    });
    // Alert exactly when crossing the threshold and every multiple afterward to avoid flooding
    if (recentFailures >= LOGIN_SPIKE_THRESHOLD && recentFailures % LOGIN_SPIKE_THRESHOLD === 0) {
      await dispatchSystemAdminSecurityAlert({
        action: "LOGIN_FAILED_SPIKE",
        severity: "HIGH",
        summary: `${recentFailures} failed login attempts in the last 10 minutes${params.ipAddress ? ` from IP ${params.ipAddress}` : ""}`,
        userId: params.userId,
        agencyId: params.agencyId,
        ipAddress: params.ipAddress,
      });
    }
  }
}

export function checkBackupFreshnessFromDisk(): {
  status: "ok" | "overdue" | "unconfigured";
  ageHours: number | null;
} {
  const statusDir = process.env.BACKUP_STATUS_DIR || "/var/lib/gasagency-backup";
  const markerPath = path.join(statusDir, "last_success_epoch");
  try {
    if (!fs.existsSync(markerPath)) {
      return { status: "unconfigured", ageHours: null };
    }
    const raw = fs.readFileSync(markerPath, "utf8").trim();
    const lastEpoch = Number(raw);
    if (!Number.isFinite(lastEpoch) || lastEpoch <= 0) {
      return { status: "overdue", ageHours: null };
    }
    const ageSec = Math.floor(Date.now() / 1000) - lastEpoch;
    const ageHours = Math.max(0, Math.round((ageSec / 3600) * 10) / 10);
    return {
      status: ageSec > BACKUP_OVERDUE_SECONDS ? "overdue" : "ok",
      ageHours,
    };
  } catch {
    return { status: "unconfigured", ageHours: null };
  }
}

/** Builds and sends the last-24h security digest + backup freshness check to SYSTEM_ADMIN. */
export async function runDailySecurityDigest(): Promise<{
  totalEvents: number;
  countsByAction: Record<string, number>;
  backupStatus: string;
  alerted: boolean;
}> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const events = await prisma.auditLog.groupBy({
    by: ["action"],
    where: {
      createdAt: { gte: since },
      action: { in: [...DIGEST_SECURITY_EVENTS] },
    },
    _count: { action: true },
  });

  const countsByAction: Record<string, number> = {};
  let totalEvents = 0;
  for (const row of events) {
    countsByAction[row.action] = row._count.action;
    totalEvents += row._count.action;
  }

  const backup = checkBackupFreshnessFromDisk();
  if (backup.status === "overdue") {
    await dispatchSystemAdminSecurityAlert({
      action: "BACKUP_OVERDUE",
      severity: "CRITICAL",
      summary: `Database backup is overdue (${backup.ageHours ?? "unknown"}h since last success; threshold 26h).`,
    });
  }

  const origin = process.env.NEXTAUTH_URL || "unknown-origin";
  const summaryLines = DIGEST_SECURITY_EVENTS.map(
    (action) => `• ${action}: ${countsByAction[action] ?? 0}`
  );
  summaryLines.push(`• DB Backup Status: ${backup.status}${backup.ageHours != null ? ` (${backup.ageHours}h old)` : ""}`);

  const textBody = [
    `[GasAgency Daily Security Digest] ${new Date().toISOString().slice(0, 10)} (${origin})`,
    `Total flagged security events (24h): ${totalEvents}`,
    ...summaryLines,
  ].join("\n");

  const telegramSent = await sendTelegramAlert(textBody);

  let emailSent = false;
  if (process.env.RESEND_API_KEY?.trim()) {
    const recipients = await getSystemAdminEmails().catch(() => []);
    if (recipients.length > 0) {
      const rowsHtml = summaryLines
        .map((l) => `<li style="margin:4px 0;font-family:monospace;font-size:13px;">${escapeHtml(l)}</li>`)
        .join("");
      const res = await sendEmail({
        to: recipients,
        subject: `[GasAgency] Daily Security Digest — ${totalEvents} event(s), backup=${backup.status}`,
        html: `<div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:20px;border:1px solid #e4e4e7;border-radius:10px;">
          <h2 style="margin:0 0 8px;">Daily Security Digest (Last 24h)</h2>
          <p style="color:#52525b;font-size:13px;">Origin: ${escapeHtml(origin)} · Total security events: <strong>${totalEvents}</strong></p>
          <ul style="padding-left:18px;color:#18181b;">${rowsHtml}</ul>
        </div>`,
        devLabel: "SEC_DIGEST",
      });
      emailSent = res.delivered;
    }
  }

  logger.info("daily_security_digest_completed", {
    totalEvents,
    countsByAction,
    backupStatus: backup.status,
    telegramSent,
    emailSent,
  });

  return {
    totalEvents,
    countsByAction,
    backupStatus: backup.status,
    alerted: telegramSent || emailSent,
  };
}

