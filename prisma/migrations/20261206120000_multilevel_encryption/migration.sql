-- Multi-level encryption (docs/DB_ENCRYPTION_PLAN.md): key hierarchy tables, blind-index
-- columns, tenant binding of ciphertext, and the crypto-shredding guard.

-- DropIndex
DROP INDEX "Customer_agencyId_phone_idx";

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "addressIdx" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "phoneIdx" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "phoneIdx" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "TenantKey" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "keyClass" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "wrappedKey" TEXT,
    "wrappedBy" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retiredAt" TIMESTAMP(3),
    "destroyedAt" TIMESTAMP(3),

    CONSTRAINT "TenantKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KeyShredRequest" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "executedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),

    CONSTRAINT "KeyShredRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TenantKey_agencyId_keyClass_status_idx" ON "TenantKey"("agencyId", "keyClass", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TenantKey_agencyId_keyClass_version_key" ON "TenantKey"("agencyId", "keyClass", "version");

-- CreateIndex
CREATE INDEX "KeyShredRequest_agencyId_idx" ON "KeyShredRequest"("agencyId");

-- CreateIndex
CREATE INDEX "Customer_phoneIdx_idx" ON "Customer" USING GIN ("phoneIdx");

-- CreateIndex
CREATE INDEX "Customer_addressIdx_idx" ON "Customer" USING GIN ("addressIdx");


-- ─── Two different people must agree to destroy an agency's keys ────────────
ALTER TABLE "KeyShredRequest" ADD CONSTRAINT "KeyShredRequest_two_person_chk"
  CHECK ("approvedById" IS NULL OR "approvedById" <> "requestedById");

-- ─── TenantKey: wrapped keys never change; deletion is impossible; destruction only
-- through an approved shred request that is at least 30 days old. This holds for the app
-- role too, so SQL injection cannot brick or swap an agency's keys.
CREATE FUNCTION app_guard_tenant_key() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $fn$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'TenantKey rows are never deleted (crypto-shred them instead)';
  END IF;
  IF NEW."agencyId" IS DISTINCT FROM OLD."agencyId" OR NEW."keyClass" IS DISTINCT FROM OLD."keyClass"
     OR NEW.version IS DISTINCT FROM OLD.version OR NEW."wrappedBy" IS DISTINCT FROM OLD."wrappedBy"
     OR NEW."createdAt" IS DISTINCT FROM OLD."createdAt" THEN
    RAISE EXCEPTION 'TenantKey identity columns are immutable';
  END IF;
  IF OLD.status = 'destroyed' THEN
    RAISE EXCEPTION 'A destroyed key cannot be changed';
  END IF;
  IF NEW.status = 'destroyed' THEN
    IF NEW."wrappedKey" IS NOT NULL THEN
      RAISE EXCEPTION 'Destroying a key must erase wrappedKey';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM "KeyShredRequest" r
       WHERE r."agencyId" = NEW."agencyId" AND r."approvedAt" IS NOT NULL
         AND r."cancelledAt" IS NULL AND r."requestedAt" <= now() - interval '30 days') THEN
      RAISE EXCEPTION 'Crypto-shredding needs an approved KeyShredRequest at least 30 days old';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."wrappedKey" IS DISTINCT FROM OLD."wrappedKey" THEN
    RAISE EXCEPTION 'wrappedKey is immutable (rotate by adding a new version)';
  END IF;
  IF NEW.status NOT IN ('active', 'retired') THEN
    RAISE EXCEPTION 'Invalid TenantKey status %', NEW.status;
  END IF;
  RETURN NEW;
END
$fn$;

CREATE TRIGGER "tenant_key_guard" BEFORE UPDATE OR DELETE ON "TenantKey"
  FOR EACH ROW EXECUTE FUNCTION app_guard_tenant_key();
CREATE TRIGGER "tenant_key_no_truncate" BEFORE TRUNCATE ON "TenantKey"
  FOR EACH STATEMENT EXECUTE FUNCTION audit.reject_change();
ALTER TABLE "TenantKey" ADD CONSTRAINT "TenantKey_status_chk"
  CHECK (status IN ('active', 'retired', 'destroyed'));
ALTER TABLE "TenantKey" ADD CONSTRAINT "TenantKey_class_chk"
  CHECK ("keyClass" IN ('agency', 'contact', 'restricted', 'secrets', 'secrets-inner', 'index'));

-- ─── Ciphertext is bound to its tenant ──────────────────────────────────────
-- A v2 value names the agency whose key encrypted it (v2:<agencyId>.<class>.<ver>:...).
-- It may only be stored in a row of that agency ("platform" for users without one), so a
-- value can't be copied into another agency's row even by direct SQL.
CREATE FUNCTION app_check_cipher_tenant() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $fn$
DECLARE
  r jsonb := to_jsonb(NEW);
  tenant text := CASE WHEN TG_TABLE_NAME = 'Agency' THEN r->>'id' ELSE coalesce(r->>'agencyId', 'platform') END;
  col text;
  v text;
BEGIN
  FOREACH col IN ARRAY TG_ARGV LOOP
    v := r->>col;
    CONTINUE WHEN v IS NULL OR left(v, 3) <> 'v2:';
    IF split_part(split_part(v, ':', 2), '.', 1) IS DISTINCT FROM tenant THEN
      RAISE EXCEPTION 'Encrypted %.% belongs to another tenant', TG_TABLE_NAME, col
        USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  RETURN NEW;
END
$fn$;

CREATE TRIGGER "app_cipher_tenant" BEFORE INSERT OR UPDATE ON "Customer"
  FOR EACH ROW EXECUTE FUNCTION app_check_cipher_tenant('phone', 'address', 'email', 'contactPerson');
CREATE TRIGGER "app_cipher_tenant" BEFORE INSERT OR UPDATE ON "User"
  FOR EACH ROW EXECUTE FUNCTION app_check_cipher_tenant('phone', 'aadhaarNo', 'panNo', 'bankAccountNo', 'ifscCode', 'twoFactorSecret');
CREATE TRIGGER "app_cipher_tenant" BEFORE INSERT OR UPDATE ON "PersonalAccount"
  FOR EACH ROW EXECUTE FUNCTION app_check_cipher_tenant('accountNo', 'ifscCode');
CREATE TRIGGER "app_cipher_tenant" BEFORE INSERT OR UPDATE ON "Agency"
  FOR EACH ROW EXECUTE FUNCTION app_check_cipher_tenant('whatsappApiKey');

-- Key lifecycle changes go into the tamper-evident audit trail.
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "TenantKey"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "KeyShredRequest"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();

-- A destroyed key must not survive in the audit trail: never copy wrapped keys into it.
CREATE OR REPLACE FUNCTION audit.log_row_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $fn$
DECLARE
  secret_cols text[] := ARRAY['password', 'loginPin', 'twoFactorSecret', 'twoFactorBackupCodes',
                              'portalToken', 'whatsappApiKey', 'approvalToken', 'tokenHash', 'keyHash', 'secret', 'wrappedKey'];
  old_row jsonb := to_jsonb(OLD);
  diff jsonb;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(n.key, CASE WHEN n.key = ANY (secret_cols) THEN '"[changed]"'::jsonb ELSE n.value END)
    INTO diff
    FROM jsonb_each(to_jsonb(NEW)) n
    WHERE n.key NOT IN ('updatedAt', 'lastLoginAt', 'failedLoginAttempts', 'lockedUntil')
      AND n.value IS DISTINCT FROM old_row->n.key;
    IF diff IS NULL THEN RETURN NEW; END IF;  -- only bookkeeping columns changed
  END IF;
  INSERT INTO audit.row_change (table_name, op, row_id, agency_id, old_row, changes)
  VALUES (TG_TABLE_NAME, TG_OP, old_row->>'id',
          CASE WHEN TG_TABLE_NAME = 'Agency' THEN old_row->>'id' ELSE old_row->>'agencyId' END,
          old_row - secret_cols, diff);
  RETURN NULL;
END
$fn$;
