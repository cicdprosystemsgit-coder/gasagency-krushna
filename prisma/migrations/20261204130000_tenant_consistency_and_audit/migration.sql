-- Phase 3: tenant-consistent references, per-agency vehicle numbers, immutable audit trail.
-- See docs/SECURITY_HARDENING_PLAN.md (Phase 3 items 2, 3 and 7).

-- ─── 1. One vehicle number per agency ────────────────────────────────────────
DO $$
DECLARE dup text;
BEGIN
  SELECT string_agg(format('%s/%s (x%s)', "agencyId", "vehicleNo", n), ', ') INTO dup
  FROM (SELECT "agencyId", "vehicleNo", count(*) n FROM "DeliveryVehicle" GROUP BY 1, 2 HAVING count(*) > 1) d;
  IF dup IS NOT NULL THEN
    RAISE EXCEPTION 'Duplicate vehicle numbers within an agency — rename them, then re-run the migration: %', dup;
  END IF;
END $$;

CREATE UNIQUE INDEX "DeliveryVehicle_agencyId_vehicleNo_key" ON "DeliveryVehicle"("agencyId", "vehicleNo");

-- ─── 2. Tenant-consistent references ─────────────────────────────────────────
-- A row may only reference rows of its own agency. Implemented as a trigger (Prisma does
-- not manage triggers, so this causes no schema drift) instead of composite FKs.
-- Arguments: pairs of (fk column, parent table). Parents without an agency (SYSTEM_ADMIN
-- users) and children without an agency are not checked. On UPDATE only changed
-- references are checked, so legacy rows stay editable.
CREATE OR REPLACE FUNCTION app_enforce_same_agency() RETURNS trigger
LANGUAGE plpgsql AS $fn$
DECLARE
  new_row jsonb := to_jsonb(NEW);
  old_row jsonb := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE NULL END;
  child_agency text := new_row->>'agencyId';
  col text; parent text; ref text; parent_agency text;
  i int := 0;
BEGIN
  IF child_agency IS NULL THEN RETURN NEW; END IF;
  WHILE i < TG_NARGS LOOP
    col := TG_ARGV[i];
    parent := TG_ARGV[i + 1];
    i := i + 2;
    ref := new_row->>col;
    CONTINUE WHEN ref IS NULL;
    CONTINUE WHEN TG_OP = 'UPDATE'
      AND ref IS NOT DISTINCT FROM old_row->>col
      AND child_agency IS NOT DISTINCT FROM old_row->>'agencyId';
    EXECUTE format('SELECT "agencyId" FROM %I WHERE id = $1', parent) INTO parent_agency USING ref;
    IF parent_agency IS NOT NULL AND parent_agency <> child_agency THEN
      RAISE EXCEPTION 'Cross-agency reference rejected: %.% -> %', TG_TABLE_NAME, col, parent
        USING ERRCODE = 'foreign_key_violation';
    END IF;
  END LOOP;
  RETURN NEW;
END
$fn$;

CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "Attendance"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('employeeId', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "AttendanceRegularization"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('employeeId', 'User', 'reviewedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "CashierVerificationReport"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('adminApprovedById', 'User', 'dailyClosingId', 'DailyClosing', 'managerReviewedById', 'User', 'submittedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "ChequeRegister"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('addedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "CommercialSale"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('addedById', 'User', 'customerId', 'Customer', 'deliveredById', 'User', 'productId', 'Product');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "CompanyPayment"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('addedById', 'User', 'productId', 'Product');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "CreditLedgerEntry"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('addedById', 'User', 'customerId', 'Customer', 'deliveryRecordId', 'DeliveryRecord', 'officeTransactionId', 'OfficeTransaction');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "CustomerComplaint"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('customerId', 'Customer', 'resolvedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "CylinderClosing"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('confirmedById', 'User', 'deliveryBoyId', 'User', 'godownKeeperId', 'User', 'vehicleId', 'DeliveryVehicle');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "DailyCashReconciliation"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('reconciledById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "DailyClosing"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('cashierVerifiedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "DailyClosingEmployee"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('cashierVerifiedById', 'User', 'dailyClosingId', 'DailyClosing', 'deliveryBoyId', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "DailySummary"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('approvedByAdminId', 'User', 'approvedByManagerId', 'User', 'submittedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "DeliveryCountRequest"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('fulfilledById', 'User', 'requestedById', 'User', 'reviewedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "DeliveryPhotoBackup"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('triggeredById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "DeliveryRecord"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('customerId', 'Customer', 'deliveredById', 'User', 'productId', 'Product');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "DeliveryRoute"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('assignedToId', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "DeliveryTarget"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('employeeId', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "DeliveryVehicle"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('assignedToId', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "Document"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('uploadedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "EmployeeExpense"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('adminId', 'User', 'categoryId', 'ExpenseCategory', 'managerId', 'User', 'submittedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "EmployeeSalaryProfile"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('employeeId', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "Expense"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('addedById', 'User', 'categoryId', 'ExpenseCategory');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "FdLoanRecord"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('addedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "GodownDayEndReport"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('adminConfirmedById', 'User', 'managerVerifiedById', 'User', 'submittedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "GodownInventory"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('productId', 'Product', 'recordedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "GodownRecord"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('submittedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "LeaveBalance"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('employeeId', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "LeaveRequest"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('employeeId', 'User', 'reviewedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "Notification"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('userId', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "OfficeTransaction"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('addedById', 'User', 'customerId', 'Customer', 'inventoryId', 'Product');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "OilCompanyLedger"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('addedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "PaymentReceipt"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('collectedById', 'User', 'customerId', 'Customer');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "PersonalAccount"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('ownerId', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "PersonalTransaction"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('accountId', 'PersonalAccount', 'addedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "PersonalUdhaari"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('addedById', 'User', 'fromAccountId', 'PersonalAccount', 'toAccountId', 'PersonalAccount');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "ProductUpdateHistory"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('productId', 'Product');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "RegulatorRecord"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('customerId', 'Customer', 'officeTransactionId', 'OfficeTransaction', 'replacedById', 'RegulatorRecord');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "SalaryAdvance"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('employeeId', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "SalaryBonus"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('employeeId', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "SalaryDrawing"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('employeeId', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "SalaryPaymentRequest"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('employeeId', 'User', 'managerReviewedById', 'User', 'requestedById', 'User', 'reviewedById', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "SecurityChangeRequest"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('reviewedById', 'User', 'userId', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "StockRecord"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('productId', 'Product');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "UserFcmToken"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('userId', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "UserPermission"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('userId', 'User');
CREATE TRIGGER "app_same_agency" BEFORE INSERT OR UPDATE ON "VehicleTripLog"
  FOR EACH ROW EXECUTE FUNCTION app_enforce_same_agency('recordedById', 'User', 'vehicleId', 'DeliveryVehicle');

-- ─── 3. Immutable audit trail ────────────────────────────────────────────────
-- Every UPDATE/DELETE on financial and permission tables is copied (old row + changed
-- columns) into audit.row_change, so even direct DB edits leave a trace. Lives in its own
-- schema, which Prisma does not manage. The table rejects UPDATE/DELETE/TRUNCATE; with the
-- least-privilege roles (prisma/sql/db-roles.sql) the app role cannot drop that guard.
CREATE SCHEMA IF NOT EXISTS audit;

CREATE TABLE audit.row_change (
  id          bigserial PRIMARY KEY,
  changed_at  timestamptz NOT NULL DEFAULT now(),
  table_name  text        NOT NULL,
  op          text        NOT NULL,
  row_id      text,
  agency_id   text,
  old_row     jsonb       NOT NULL,
  changes     jsonb,
  db_user     text        NOT NULL DEFAULT session_user,  -- login role (current_user is the definer inside the trigger)
  app_user    text        DEFAULT current_setting('app.user_id', true)
);
CREATE INDEX row_change_table_row_idx ON audit.row_change (table_name, row_id);
CREATE INDEX row_change_agency_time_idx ON audit.row_change (agency_id, changed_at);

CREATE OR REPLACE FUNCTION audit.log_row_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $fn$
DECLARE
  secret_cols text[] := ARRAY['password', 'loginPin', 'twoFactorSecret', 'twoFactorBackupCodes'];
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
  VALUES (TG_TABLE_NAME, TG_OP, old_row->>'id', old_row->>'agencyId', old_row - secret_cols, diff);
  RETURN NULL;
END
$fn$;

CREATE OR REPLACE FUNCTION audit.reject_change() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  RAISE EXCEPTION 'audit.row_change is append-only';
END
$fn$;

CREATE TRIGGER row_change_append_only BEFORE UPDATE OR DELETE ON audit.row_change
  FOR EACH ROW EXECUTE FUNCTION audit.reject_change();
CREATE TRIGGER row_change_no_truncate BEFORE TRUNCATE ON audit.row_change
  FOR EACH STATEMENT EXECUTE FUNCTION audit.reject_change();

CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "CommercialSale"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "CreditLedgerEntry"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "OfficeTransaction"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "RegulatorRecord"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "PaymentReceipt"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "GstInvoice"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "CompanyPayment"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "Expense"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "EmployeeExpense"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "SalaryDrawing"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "SalaryAdvance"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "SalaryBonus"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "SalaryPaymentRequest"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "EmployeeSalaryProfile"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "PersonalAccount"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "PersonalTransaction"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "PersonalUdhaari"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "UdhaariRecovery"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "ChequeRegister"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "OilCompanyLedger"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "VendorLedger"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "VendorLedgerEntry"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "FdLoanRecord"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "EmiPayment"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "DailyClosing"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "DailyClosingEmployee"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "CashierVerificationReport"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "DailyCashReconciliation"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "Product"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "StockRecord"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "GodownInventory"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "DeliveryRecord"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "User"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "RolePermission"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "UserPermission"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
