#!/usr/bin/env node
/**
 * Security check: every exported server action must be authorized on the server.
 * (docs/SECURITY_HARDENING_PLAN.md, Phase 1)
 *
 * In a "use server" file every exported async function is a public POST
 * endpoint, whatever the UI shows. This script fails (exit 1) when:
 *   1. an exported action has no recognised server-side guard, or
 *   2. an action accepts an `agencyId` parameter (the agency must come from the
 *      session, never from the caller), unless explicitly allow-listed.
 *
 * Run: npm run security:check
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ACTIONS_DIR = path.join(ROOT, "src", "app", "actions");

/** Guards that enforce RBAC / role checks. */
const STRONG_GUARD = /\b(authorize|getAuthorizedSession|requireAuth|requireAdmin|requireSystemAdmin)\(/;
/** Explicit inline role gate, e.g. session.role !== "SYSTEM_ADMIN" / [..].includes(session.role). */
const ROLE_GATE = /session\.role\s*!==\s*["']\w+["']|\]\.includes\(session\.role\)/;
/** Plain authentication (no RBAC) — only allowed in self-service files below. */
const SESSION_GUARD = /\bgetSession\(\)/;

/** Files whose actions act only on the caller's own account → session check is enough. */
const SELF_SERVICE_FILES = new Set([
  "notifications", "profile", "twofa", "security-requests", "locale", "cashfree", "subscription",
]);

/** Intentionally public endpoints (must be rate-limited + validated). */
const PUBLIC = new Set([
  "auth.loginAction", "auth.loginWithPinAction", "auth.verify2FALogin", "auth.cancel2FALoginAction",
  "auth.logoutAction",
  "signup.signupAgencyAction", "signup.verifyAgencySignupOtpAction", "signup.resendSignupOtpAction",
  "demo.submitDemoRequest",
  "customer-portal.getCustomerPortalData", "customer-portal.raiseComplaintFromPortal",
  "locale.setLocaleCookie", "locale.setGoogleTranslateCookie",
]);

/** Thin wrappers that only delegate to a guarded action in the same file. */
const DELEGATES = new Set([
  "assets.generateAssetsExcelReport", "export.exportToExcel", "godown.createGodownRecord",
]);

/** Session-only by design (data is passed in by already-authorized pages). */
const SESSION_ONLY = new Set([
  "excel-export.getAgencyExportHeaderAction", "excel-export.generateExcelWorkbookAction",
]);

/** Actions allowed to take an agencyId argument (verified against the session inside). */
const AGENCY_PARAM_OK = new Set([
  "cylinder-closing.getPendingReturnClosingsForGodown", // rejects if != session agency
  "subscription.checkSubscriptionStatus",               // rejects if != session agency (or SYSTEM_ADMIN)
  "subscription.assignPlan", "subscription.startTrial",  // SYSTEM_ADMIN only
  "subscription.setAgencyLockMode", "subscription.extendAgencyAccess",          // SYSTEM_ADMIN only
  "subscription.updateAgencyLockSettings", "subscription.getAgencyAccessHistory", // SYSTEM_ADMIN only
  "system-admin.updateAgencyFeatures", "system-admin.addAgencyUser", "system-admin.toggleAgencyUser",
  "system-admin.impersonateAgency",                      // SYSTEM_ADMIN only
  "system-admin.emergencyRevokeAgencySessions",          // SYSTEM_ADMIN only
  "customer-portal.getCustomerPortalData",               // public; optional scope filter
  // Ignore the argument unless the caller is SYSTEM_ADMIN (who cannot pass the RBAC guard anyway)
  "godown-inventory.getGodownInventoryMovements", "godown-inventory.getGodownStockLevels",
  "gst-invoicing.getProductStockMap",
]);

const problems = [];
let checked = 0;

for (const file of fs.readdirSync(ACTIONS_DIR).filter((f) => f.endsWith(".ts")).sort()) {
  const key = file.replace(/\.ts$/, "");
  const src = fs.readFileSync(path.join(ACTIONS_DIR, file), "utf8");
  if (!/^\s*["']use server["']/.test(src)) continue;

  for (const part of src.split(/\nexport async function /).slice(1)) {
    const fn = part.match(/^(\w+)/)[1];
    const id = `${key}.${fn}`;
    const signature = part.slice(0, part.indexOf("{") + 1);
    const head = part.slice(0, 1500);
    checked++;

    if (/\bagencyId\s*[?]?:/.test(signature) && !AGENCY_PARAM_OK.has(id)) {
      problems.push(`${id}: takes an agencyId parameter — derive the agency from the session instead`);
    }

    if (PUBLIC.has(id) || DELEGATES.has(id)) continue;
    if (STRONG_GUARD.test(head)) continue;
    if (SESSION_GUARD.test(head) && ROLE_GATE.test(head)) continue;
    if (SESSION_GUARD.test(head) && (SELF_SERVICE_FILES.has(key) || SESSION_ONLY.has(id))) continue;

    problems.push(
      SESSION_GUARD.test(head)
        ? `${id}: only checks login — use getAuthorizedSession(resource, action) or authorize({ permission })`
        : `${id}: no server-side authorization guard`
    );
  }
}

// Exported non-async helpers in "use server" files are also endpoints if functions.
for (const file of fs.readdirSync(ACTIONS_DIR).filter((f) => f.endsWith(".ts"))) {
  const src = fs.readFileSync(path.join(ACTIONS_DIR, file), "utf8");
  if (!/^\s*["']use server["']/.test(src)) continue;
  for (const m of src.matchAll(/\nexport (?:const|function) (\w+)/g)) {
    problems.push(`${file.replace(/\.ts$/, "")}.${m[1]}: non-async export in a "use server" file — move it to src/lib/server`);
  }
}

// Phase 5 item 7 (V28): flag NextResponse.redirect(...) built from request params without safeRedirectPath.
const SRC_DIR = path.join(ROOT, "src");
function walkTs(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkTs(full));
    else if (/\.(ts|tsx)$/.test(ent.name)) out.push(full);
  }
  return out;
}
const REDIRECT_ALLOW_FILES = new Set([
  path.join("src", "app", "api", "delivery-photos", "view", "route.ts"),
]);
for (const full of walkTs(SRC_DIR)) {
  const rel = path.relative(ROOT, full);
  if (REDIRECT_ALLOW_FILES.has(rel)) continue;
  const src = fs.readFileSync(full, "utf8");
  for (const m of src.matchAll(/NextResponse\.redirect\(/g)) {
    const start = Math.max(0, m.index - 400);
    const end = Math.min(src.length, m.index + 200);
    const snippet = src.slice(start, end);
    const callArg = src.slice(m.index, Math.min(src.length, m.index + 160));
    const usesReqParam = /searchParams\.get|req\.nextUrl\.search|\?next=|\?redirect=|\bnextPath\b|\bredirectTo\b|\breturnUrl\b/.test(snippet);
    const isFixedLiteral = /^NextResponse\.redirect\(\s*new URL\(\s*["']\//.test(callArg);
    if (usesReqParam && !isFixedLiteral && !/\bsafeRedirectPath\(/.test(src)) {
      problems.push(`${rel}: NextResponse.redirect() uses a request parameter without safeRedirectPath()`);
    }
  }
}

if (problems.length) {
  console.error(`✖ security:check — ${problems.length} problem(s) in ${checked} server actions:\n`);
  for (const p of problems) console.error("  - " + p);
  process.exit(1);
}
console.log(`✔ security:check — ${checked} server actions, all guarded`);
