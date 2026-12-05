import { NextRequest } from "next/server";
import { logger } from "@/lib/logger";
import { checkRateLimit } from "@/lib/rateLimiter";
import { getClientIp } from "@/lib/server/crypto-utils";

export const dynamic = "force-dynamic";

/**
 * POST /api/csp-report — Content-Security-Policy violation sink (M10 / V40).
 *
 * Public by necessity: browsers send these without credentials. Hardened accordingly:
 * per-IP rate limit, 16 KB body cap, only whitelisted fields logged (truncated), and the
 * response is always an empty 204 so it can't be used as an oracle or reflection point.
 *
 * Accepts both formats:
 *  - legacy `report-uri`  → application/csp-report  `{ "csp-report": { ... } }`
 *  - Reporting API `report-to` → application/reports+json  `[{ type: "csp-violation", body: { ... } }]`
 */
const MAX_BODY_BYTES = 16 * 1024;
const FIELDS = [
  "documentURL", "document-uri",
  "blockedURL", "blocked-uri",
  "effectiveDirective", "effective-directive", "violated-directive",
  "disposition", "sourceFile", "source-file", "lineNumber", "line-number",
  "statusCode", "status-code", "sample", "script-sample",
] as const;

function pick(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object") return out;
  const obj = raw as Record<string, unknown>;
  for (const f of FIELDS) {
    const v = obj[f];
    if (v === undefined || v === null || v === "") continue;
    // Strip query strings: page URLs can carry tokens (e.g. portal links, ?next=)
    let s = String(v).slice(0, 300);
    if (/^https?:\/\//i.test(s)) s = s.split(/[?#]/)[0];
    out[f] = s;
  }
  return out;
}

const noContent = () => new Response(null, { status: 204 });

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  if (!(await checkRateLimit(`csp-report:${ip}`, 30, 60_000))) return noContent();

  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > MAX_BODY_BYTES) return noContent();

  let text: string;
  try {
    text = await req.text();
  } catch {
    return noContent();
  }
  if (text.length > MAX_BODY_BYTES) return noContent();

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return noContent();
  }

  const reports: Record<string, string>[] = [];
  if (Array.isArray(parsed)) {
    for (const r of parsed.slice(0, 10)) {
      const rec = r as { type?: unknown; body?: unknown };
      if (rec?.type === "csp-violation") reports.push(pick(rec.body));
    }
  } else if (parsed && typeof parsed === "object" && "csp-report" in parsed) {
    reports.push(pick((parsed as Record<string, unknown>)["csp-report"]));
  }

  for (const r of reports) {
    if (Object.keys(r).length > 0) logger.warn("csp_violation", { ...r, ip });
  }
  return noContent();
}
