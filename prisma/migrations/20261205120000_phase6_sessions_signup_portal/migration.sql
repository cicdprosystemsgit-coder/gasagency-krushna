-- Phase 6: refresh-token families, signup verification, customer portal tokens & unique customerCode.
-- See docs/SECURITY_AUDIT_2026-12-05.md (Phase 6 items 1–3; V29, V34, V39/V23).

-- ─── 1. AgencyStatus + signup verification fields (V34) ───────────────────────
ALTER TYPE "AgencyStatus" ADD VALUE IF NOT EXISTS 'PENDING_VERIFICATION';

ALTER TABLE "Agency"
  ADD COLUMN IF NOT EXISTS "verificationCodeHash"  TEXT,
  ADD COLUMN IF NOT EXISTS "verificationExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "verificationAttempts"  INTEGER NOT NULL DEFAULT 0;

-- ─── 2. RefreshToken familyId + lastUsedAt (V29 / Active sessions) ────────────
ALTER TABLE "RefreshToken"
  ADD COLUMN IF NOT EXISTS "familyId"   TEXT,
  ADD COLUMN IF NOT EXISTS "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "RefreshToken" SET "familyId" = "jti" WHERE "familyId" IS NULL;

ALTER TABLE "RefreshToken" ALTER COLUMN "familyId" SET NOT NULL;

CREATE INDEX IF NOT EXISTS "RefreshToken_familyId_idx" ON "RefreshToken"("familyId");

-- ─── 3. Customer.portalToken + per-agency customerCode uniqueness (V39 / V23) ─
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "portalToken" TEXT;

UPDATE "Customer"
  SET "portalToken" = replace(gen_random_uuid()::text, '-', '')
  WHERE "portalToken" IS NULL;

ALTER TABLE "Customer" ALTER COLUMN "portalToken" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "Customer_portalToken_key" ON "Customer"("portalToken");

DO $$
DECLARE dup text;
BEGIN
  SELECT string_agg(format('%s/%s (x%s)', "agencyId", "customerCode", n), ', ') INTO dup
  FROM (
    SELECT "agencyId", "customerCode", count(*) n
    FROM "Customer"
    WHERE "customerCode" IS NOT NULL
    GROUP BY 1, 2
    HAVING count(*) > 1
  ) d;
  IF dup IS NOT NULL THEN
    RAISE EXCEPTION 'Duplicate customerCode within an agency — deduplicate them before applying Customer_agencyId_customerCode_key: %', dup;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "Customer_agencyId_customerCode_key"
  ON "Customer"("agencyId", "customerCode");

