import "server-only";

import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { lookup } from "node:dns/promises";
import net from "node:net";

/** True for loopback, private, link-local, CGNAT, multicast and reserved addresses. */
function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivateIp(v6.slice(7));
  return v6 === "::1" || v6 === "::" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80");
}

/**
 * SSRF protection for admin-supplied webhook URLs: https only, no credentials,
 * default port, and the host must resolve exclusively to public IP addresses.
 * Checked at creation AND before every delivery (DNS can change).
 */
export async function isSafeWebhookUrl(raw: string): Promise<boolean> {
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  if (u.port && u.port !== "443") return false;
  const host = u.hostname.replace(/^\[|\]$/g, ""); // IPv6 literals come bracketed
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
  try {
    const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    return addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address));
  } catch {
    return false;
  }
}

// ── Fire webhook event (internal utility) ────────────────────────────────────
export async function fireWebhookEvent(agencyId: string, event: string, payload: object) {
  const hooks = await prisma.webhook.findMany({
    where: { agencyId, isActive: true, events: { has: event } },
  });

  const results = await Promise.allSettled(
    hooks.map(async (hook) => {
      if (!(await isSafeWebhookUrl(hook.url))) throw new Error("Blocked unsafe webhook URL");
      const body = JSON.stringify({ event, payload, timestamp: new Date().toISOString() });
      const sig = crypto.createHmac("sha256", hook.secret).update(body).digest("hex");

      await fetch(hook.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-GasAgency-Signature": `sha256=${sig}`,
          "X-GasAgency-Event": event,
        },
        body,
        signal: AbortSignal.timeout(5000),
        redirect: "manual", // never follow redirects to internal hosts
      });
    })
  );

  return results;
}
