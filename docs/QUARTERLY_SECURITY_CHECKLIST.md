# Quarterly Security & Operations Maintenance Checklist

**Audit Reference:** [SECURITY_AUDIT_2026-12-05.md](SECURITY_AUDIT_2026-12-05.md) — Phase 8, Item 4 & Section 6

Run every quarter (Jan / Apr / Jul / Oct) and before any major release or large enterprise onboarding:

---

## Automated Checks (`.github/workflows/quarterly-security.yml`)
- [ ] `npm audit --omit=dev --audit-level=critical` shows `0` critical advisories.
- [ ] `npm audit --omit=dev --audit-level=high` reviewed; dependency upgrade PR planned for any actionable advisories or Dependabot alerts.
- [ ] `npx tsc --noEmit`, `npm run security:check`, `npm run test:validation`, `npm run test:rbac`, and `npm run test:db` pass.
- [ ] `gitleaks` full-history scan passes cleanly with zero tracked `.env*`, `*.jks`, `*.keystore`, or `logs/` files.

## Code & Architecture Spot-Checks
- [ ] Zero new `"use server"` exports missing `getAuthorizedSession`, `authorize`, or explicit allow-listing in [scripts/check-action-auth.mjs](../scripts/check-action-auth.mjs).
- [ ] Zero redirects built from request parameters without `safeRedirectPath`.
- [ ] Every new `prisma.*` tenant query enforces `agencyId` scope (or uses `ctx.db`).
- [ ] Every new upload route/action validates size & magic bytes through `src/lib/server/uploads.ts`.
- [ ] Every new public form/endpoint enforces rate limiting, Zod schema validation, and Turnstile CAPTCHA if creating records.

## Infrastructure, Backup & Penetration Testing
- [ ] Monthly/quarterly test restore via `scripts/restore-db.sh --verify-only` completed (`< 31 days` old).
- [ ] Production backup freshness < 26 hours and `/api/health` + TLS certificate expiry (`>= 21 days`) green.
- [ ] External penetration test scheduled/completed prior to major multi-tenant onboarding.

