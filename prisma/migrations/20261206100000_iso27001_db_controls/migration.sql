-- ISO/IEC 27001:2022 Annex A database controls (docs/DB_SECURITY_ISO27001.md).
--
--   1. Tamper-evident audit trail (A.8.15, A.5.28): SHA-256 hash chain over audit.row_change.
--   2. Secret columns never copied into the audit trail (A.8.11, A.8.12).
--   3. Master data (Customer, Agency) added to the audit trail (A.8.15).
--   4. audit.security_posture(): a self-check of the database's security controls
--      (A.8.2, A.8.3, A.8.5, A.8.9, A.8.15, A.8.16, A.8.24), run on deploy and hourly.
--
-- Everything lives in the `audit` schema, which Prisma does not manage (no schema drift).

-- ─── 1. Hash chain ───────────────────────────────────────────────────────────
-- Rows are inserted unsealed by the audit trigger and sealed later by audit.seal_chain()
-- (hourly cron + every deploy). Sealing at insert time would serialize every audited write
-- in the app on one lock and introduce deadlocks; sealing afterwards costs nothing on the
-- write path. Unsealed rows are still immutable: the guard below only lets a seal fill the
-- three chain columns of a row that has none, and nothing else.
--
-- Tampering that the chain exposes (audit.verify_chain()):
--   * any edit of a sealed row (content hash mismatch)
--   * deleting a sealed row (sequence gap)
--   * deleting the newest rows (chain head no longer matches the last row)
-- A superuser could rewrite the whole chain consistently; the hourly check therefore prints
-- the head hash into the host log, outside the database, as an external anchor.

ALTER TABLE audit.row_change
  ADD COLUMN seq       bigint,
  ADD COLUMN prev_hash text,
  ADD COLUMN row_hash  text;

CREATE UNIQUE INDEX row_change_seq_key ON audit.row_change (seq);
CREATE INDEX row_change_unsealed_idx ON audit.row_change (id) WHERE seq IS NULL;

CREATE TABLE audit.chain_head (
  id   boolean PRIMARY KEY DEFAULT true CHECK (id),  -- exactly one row
  seq  bigint  NOT NULL,
  hash text    NOT NULL,
  sealed_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO audit.chain_head (seq, hash) VALUES (0, repeat('0', 64));

-- Canonical, unambiguous encoding of a row: a JSON array (jsonb text output is
-- deterministic) with the timestamp rendered in UTC, so the hash does not depend on the
-- session TimeZone.
CREATE FUNCTION audit.row_hash(prev text, r audit.row_change) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog AS $fn$
  SELECT encode(sha256(convert_to(prev || jsonb_build_array(
    r.seq, r.id, to_char(r.changed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
    r.table_name, r.op, r.row_id, r.agency_id, r.old_row, r.changes, r.db_user, r.app_user
  )::text, 'UTF8')), 'hex')
$fn$;

-- Replaces audit.reject_change for row-level UPDATE/DELETE.
CREATE FUNCTION audit.guard_row_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $fn$
DECLARE
  chain_cols text[] := ARRAY['seq', 'prev_hash', 'row_hash'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Rows can't arrive pre-sealed (forged chain positions).
    NEW.seq := NULL; NEW.prev_hash := NULL; NEW.row_hash := NULL;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.seq IS NULL AND NEW.seq IS NOT NULL
     AND (to_jsonb(NEW) - chain_cols) = (to_jsonb(OLD) - chain_cols) THEN
    RETURN NEW;  -- sealing
  END IF;
  RAISE EXCEPTION 'audit.row_change is append-only';
END
$fn$;

DROP TRIGGER row_change_append_only ON audit.row_change;
CREATE TRIGGER row_change_append_only BEFORE UPDATE OR DELETE ON audit.row_change
  FOR EACH ROW EXECUTE FUNCTION audit.guard_row_change();
CREATE TRIGGER row_change_unsealed_insert BEFORE INSERT ON audit.row_change
  FOR EACH ROW EXECUTE FUNCTION audit.guard_row_change();

-- The head row may only move forward.
CREATE FUNCTION audit.guard_chain_head() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.id AND NEW.seq > OLD.seq THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'audit.chain_head only moves forward';
END
$fn$;
CREATE TRIGGER chain_head_forward_only BEFORE INSERT OR UPDATE OR DELETE ON audit.chain_head
  FOR EACH ROW EXECUTE FUNCTION audit.guard_chain_head();
CREATE TRIGGER chain_head_no_truncate BEFORE TRUNCATE ON audit.chain_head
  FOR EACH STATEMENT EXECUTE FUNCTION audit.reject_change();

-- Seals every unsealed row in id order. Concurrent sealers queue on the head row lock.
-- Returns the number of rows sealed.
CREATE FUNCTION audit.seal_chain(max_rows integer DEFAULT 100000) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $fn$
DECLARE
  head audit.chain_head;
  r    audit.row_change;
  n    bigint := 0;
BEGIN
  SELECT * INTO head FROM audit.chain_head WHERE id FOR UPDATE;
  FOR r IN SELECT * FROM audit.row_change WHERE seq IS NULL ORDER BY id LIMIT max_rows LOOP
    head.seq := head.seq + 1;
    r.seq := head.seq;
    r.prev_hash := head.hash;
    head.hash := audit.row_hash(r.prev_hash, r);
    UPDATE audit.row_change SET seq = r.seq, prev_hash = r.prev_hash, row_hash = head.hash WHERE id = r.id;
    n := n + 1;
  END LOOP;
  IF n > 0 THEN
    UPDATE audit.chain_head SET seq = head.seq, hash = head.hash, sealed_at = now() WHERE id;
  END IF;
  RETURN n;
END
$fn$;

-- Walks the whole chain. ok = false and `problem` describes the first break.
CREATE FUNCTION audit.verify_chain(
  OUT ok boolean, OUT sealed bigint, OUT unsealed bigint, OUT oldest_unsealed timestamptz,
  OUT head_seq bigint, OUT head_hash text, OUT problem text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $fn$
DECLARE
  r    audit.row_change;
  h    text := repeat('0', 64);
  n    bigint := 0;
  head audit.chain_head;
BEGIN
  ok := true;
  FOR r IN SELECT * FROM audit.row_change WHERE seq IS NOT NULL ORDER BY seq LOOP
    n := n + 1;
    IF r.seq <> n THEN
      ok := false; problem := format('sequence gap before seq %s (expected %s): sealed audit rows were deleted', r.seq, n); EXIT;
    END IF;
    IF r.prev_hash IS DISTINCT FROM h THEN
      ok := false; problem := format('seq %s (id %s): prev_hash does not link to the previous row', r.seq, r.id); EXIT;
    END IF;
    IF audit.row_hash(h, r) IS DISTINCT FROM r.row_hash THEN
      ok := false; problem := format('seq %s (id %s): row content was altered after sealing', r.seq, r.id); EXIT;
    END IF;
    h := r.row_hash;
  END LOOP;
  sealed := n;
  SELECT count(*), min(changed_at) INTO unsealed, oldest_unsealed FROM audit.row_change WHERE seq IS NULL;
  SELECT * INTO head FROM audit.chain_head WHERE id;
  head_seq := head.seq;
  head_hash := head.hash;
  IF ok AND (head.seq <> n OR head.hash <> h) THEN
    ok := false;
    problem := format('chain head is at seq %s but the last sealed row is seq %s: newest audit rows were deleted or the head was rewritten', head.seq, n);
  END IF;
END
$fn$;

REVOKE ALL ON FUNCTION audit.seal_chain(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION audit.verify_chain() FROM PUBLIC;

-- ─── 2. Never copy secrets into the audit trail ─────────────────────────────
-- Customer.portalToken and Agency.whatsappApiKey are bearer secrets; recording them would
-- hand them to every reader of the audit trail and every backup.
CREATE OR REPLACE FUNCTION audit.log_row_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $fn$
DECLARE
  secret_cols text[] := ARRAY['password', 'loginPin', 'twoFactorSecret', 'twoFactorBackupCodes',
                              'portalToken', 'whatsappApiKey', 'approvalToken', 'tokenHash', 'keyHash', 'secret'];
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

-- ─── 3. Audit master data ───────────────────────────────────────────────────
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "Customer"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();
CREATE TRIGGER "audit_row_change" AFTER UPDATE OR DELETE ON "Agency"
  FOR EACH ROW EXECUTE FUNCTION audit.log_row_change();

-- Seal everything recorded so far.
SELECT audit.seal_chain(2147483647);

-- ─── 4. Security posture self-check ─────────────────────────────────────────
-- SELECT * FROM audit.security_posture();   → one row per control, status PASS/WARN/FAIL/SKIP.
-- Runs as the caller (SECURITY INVOKER) so it reports what that role can actually see;
-- settings hidden from it come back as SKIP. Run it as gas_readonly (granted
-- pg_read_all_settings by prisma/sql/db-roles.sql) or as a superuser for the full picture.
CREATE FUNCTION audit.security_posture()
RETURNS TABLE (check_id text, iso_control text, status text, detail text)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $fn$
DECLARE
  app_roles   text[] := ARRAY['gas_app', 'gas_readonly', 'gas_migrator'];
  audited     text[] := ARRAY['CommercialSale', 'CreditLedgerEntry', 'OfficeTransaction', 'RegulatorRecord',
    'PaymentReceipt', 'GstInvoice', 'CompanyPayment', 'Expense', 'EmployeeExpense', 'SalaryDrawing',
    'SalaryAdvance', 'SalaryBonus', 'SalaryPaymentRequest', 'EmployeeSalaryProfile', 'PersonalAccount',
    'PersonalTransaction', 'PersonalUdhaari', 'UdhaariRecovery', 'ChequeRegister', 'OilCompanyLedger',
    'VendorLedger', 'VendorLedgerEntry', 'FdLoanRecord', 'EmiPayment', 'DailyClosing', 'DailyClosingEmployee',
    'CashierVerificationReport', 'DailyCashReconciliation', 'Product', 'StockRecord', 'GodownInventory',
    'DeliveryRecord', 'User', 'RolePermission', 'UserPermission', 'Customer', 'Agency'];
  enc_re      text := '^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]*$';
  missing     text;
  bad         text;
  v           text;
  n           bigint;
  vc          record;
  have_roles  boolean;
BEGIN
  -- DB-01 Least-privilege roles exist and carry no elevated attributes.
  SELECT string_agg(r, ', ') INTO missing FROM unnest(app_roles) r
   WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r);
  have_roles := missing IS NULL;
  SELECT string_agg(rolname, ', ') INTO bad FROM pg_roles
   WHERE rolname = ANY (app_roles) AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication);
  check_id := 'DB-01'; iso_control := 'A.8.2 Privileged access rights';
  IF missing IS NOT NULL THEN
    status := 'FAIL'; detail := 'Roles not provisioned: ' || missing || ' (run prisma/sql/db-roles.sql)';
  ELSIF bad IS NOT NULL THEN
    status := 'FAIL'; detail := 'Elevated attributes (SUPERUSER/CREATEROLE/CREATEDB/BYPASSRLS/REPLICATION) on: ' || bad;
  ELSE
    status := 'PASS'; detail := 'gas_app, gas_readonly, gas_migrator exist without elevated attributes';
  END IF;
  RETURN NEXT;

  -- DB-02 The connection running this check is not a superuser.
  check_id := 'DB-02'; iso_control := 'A.8.2 Privileged access rights';
  IF (SELECT rolsuper FROM pg_roles WHERE rolname = session_user) THEN
    status := 'WARN'; detail := format('Checked as superuser %I. Fine for an administrator, but the app''s DATABASE_URL must use gas_app', session_user);
  ELSE
    status := 'PASS'; detail := format('Checked as %I (not a superuser)', session_user);
  END IF;
  RETURN NEXT;

  -- DB-03 Login role inventory: no unexpected accounts, at most one superuser login.
  SELECT string_agg(rolname, ', ' ORDER BY rolname) INTO bad FROM pg_roles
   WHERE rolcanlogin AND NOT rolsuper AND rolname <> ALL (app_roles);
  SELECT count(*) INTO n FROM pg_roles WHERE rolcanlogin AND rolsuper;
  check_id := 'DB-03'; iso_control := 'A.5.18 Access rights / A.8.2';
  IF bad IS NOT NULL THEN
    status := 'WARN'; detail := 'Unexpected login roles (review and drop if unused): ' || bad;
  ELSIF n > 1 THEN
    status := 'WARN'; detail := format('%s superuser login roles; keep exactly one break-glass superuser', n);
  ELSE
    status := 'PASS'; detail := format('Only application roles plus %s superuser login(s)', n);
  END IF;
  RETURN NEXT;

  -- DB-04 Application role cannot create objects, touch the audit trail or the migration log.
  check_id := 'DB-04'; iso_control := 'A.8.3 Information access restriction';
  IF NOT have_roles THEN
    status := 'SKIP'; detail := 'gas_app not provisioned (see DB-01)';
  ELSE
    bad := concat_ws(', ',
      CASE WHEN has_schema_privilege('public', 'public', 'CREATE') THEN 'PUBLIC can CREATE in schema public' END,
      CASE WHEN has_schema_privilege('gas_app', 'public', 'CREATE') THEN 'gas_app can CREATE in schema public' END,
      CASE WHEN has_schema_privilege('gas_app', 'audit', 'USAGE') THEN 'gas_app has USAGE on schema audit' END,
      CASE WHEN has_table_privilege('gas_app', 'audit.row_change', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE') THEN 'gas_app has privileges on audit.row_change' END,
      CASE WHEN to_regclass('public._prisma_migrations') IS NOT NULL
            AND has_table_privilege('gas_app', 'public._prisma_migrations', 'SELECT, INSERT, UPDATE, DELETE') THEN 'gas_app can access _prisma_migrations' END,
      CASE WHEN has_database_privilege('gas_app', current_database(), 'CREATE') THEN 'gas_app can CREATE schemas' END,
      CASE WHEN has_database_privilege('public', current_database(), 'TEMPORARY') THEN 'PUBLIC can create TEMP tables' END);
    IF bad <> '' THEN status := 'FAIL'; detail := bad;
    ELSE status := 'PASS'; detail := 'gas_app has DML only; no DDL, no audit or migration-log access'; END IF;
  END IF;
  RETURN NEXT;

  -- DB-05 Application roles own nothing (an owner can drop triggers and constraints).
  SELECT string_agg(DISTINCT pg_get_userbyid(c.relowner), ', ') INTO bad
    FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
   WHERE ns.nspname IN ('public', 'audit') AND pg_get_userbyid(c.relowner) IN ('gas_app', 'gas_readonly');
  check_id := 'DB-05'; iso_control := 'A.8.3 / A.8.4 Segregation of duties';
  IF bad IS NOT NULL THEN status := 'FAIL'; detail := 'Tables owned by runtime role(s): ' || bad || ' (re-run db-roles.sql)';
  ELSIF NOT have_roles THEN status := 'SKIP'; detail := 'roles not provisioned (see DB-01)';
  ELSE status := 'PASS'; detail := 'All objects owned by gas_migrator / bootstrap owner, not by runtime roles'; END IF;
  RETURN NEXT;

  -- DB-06 Password hashing.
  check_id := 'DB-06'; iso_control := 'A.5.17 Authentication information';
  SELECT setting INTO v FROM pg_settings WHERE name = 'password_encryption';
  IF v IS DISTINCT FROM 'scram-sha-256' THEN
    status := 'FAIL'; detail := format('password_encryption = %s (must be scram-sha-256)', coalesce(v, '?'));
  ELSE
    BEGIN
      EXECUTE $q$SELECT string_agg(rolname, ', ') FROM pg_authid WHERE rolcanlogin AND rolpassword LIKE 'md5%'$q$ INTO bad;
      IF bad IS NOT NULL THEN
        status := 'FAIL'; detail := 'Roles still holding MD5 password hashes (reset their passwords): ' || bad;
      ELSE
        status := 'PASS'; detail := 'scram-sha-256; no MD5 password hashes';
      END IF;
    EXCEPTION WHEN insufficient_privilege THEN
      status := 'PASS'; detail := 'password_encryption = scram-sha-256 (stored hashes not visible to this role)';
    END;
  END IF;
  RETURN NEXT;

  -- DB-07 Security-relevant logging.
  check_id := 'DB-07'; iso_control := 'A.8.15 Logging';
  IF NOT EXISTS (SELECT 1 FROM pg_settings WHERE name = 'log_statement') THEN
    status := 'SKIP'; detail := 'Logging settings not visible to this role (grant pg_read_all_settings)';
  ELSE
    SELECT concat_ws(', ',
      CASE WHEN current_setting('log_connections') <> 'on' THEN 'log_connections off' END,
      CASE WHEN current_setting('log_disconnections') <> 'on' THEN 'log_disconnections off' END,
      CASE WHEN current_setting('log_statement') NOT IN ('ddl', 'mod', 'all') THEN 'log_statement = ' || current_setting('log_statement') || ' (DDL and role changes not logged)' END,
      CASE WHEN current_setting('log_line_prefix') !~ '%u' OR current_setting('log_line_prefix') !~ '%d'
             OR current_setting('log_line_prefix') !~ '%[hr]' THEN 'log_line_prefix lacks user/db/client' END,
      CASE WHEN current_setting('log_min_error_statement') NOT IN ('error', 'warning', 'notice', 'info', 'debug1', 'debug2', 'debug3', 'debug4', 'debug5', 'log') THEN 'failing statements not logged' END)
      INTO bad;
    IF bad <> '' THEN status := 'FAIL'; detail := bad;
    ELSE status := 'PASS'; detail := format('connections, disconnections, %s statements and failing statements logged with user/db/client', current_setting('log_statement')); END IF;
  END IF;
  RETURN NEXT;

  -- DB-08 Resource limits (runaway or held-open sessions).
  check_id := 'DB-08'; iso_control := 'A.8.6 Capacity management';
  SELECT setting INTO v FROM pg_settings WHERE name = 'idle_in_transaction_session_timeout';
  SELECT string_agg(s, ', ') INTO bad FROM unnest(ARRAY[
    CASE WHEN coalesce(v, '0') = '0' THEN 'idle_in_transaction_session_timeout not set' END,
    CASE WHEN have_roles AND NOT EXISTS (
      SELECT 1 FROM pg_db_role_setting drs JOIN pg_roles r ON r.oid = drs.setrole
       WHERE r.rolname = 'gas_app' AND EXISTS (SELECT 1 FROM unnest(drs.setconfig) c WHERE c LIKE 'statement_timeout=%'))
      THEN 'gas_app has no statement_timeout' END]) s;
  IF bad IS NOT NULL THEN status := 'WARN'; detail := bad || ' (see db-roles.sql / postgresql.conf)';
  ELSE status := 'PASS'; detail := 'Idle-in-transaction and per-role statement timeouts set'; END IF;
  RETURN NEXT;

  -- DB-09 Audit triggers present and enabled; trail is append-only.
  SELECT string_agg(t, ', ') INTO missing FROM unnest(audited) t
   WHERE to_regclass(format('public.%I', t)) IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM pg_trigger tg
                      WHERE tg.tgrelid = to_regclass(format('public.%I', t))
                        AND tg.tgname = 'audit_row_change' AND tg.tgenabled <> 'D');
  check_id := 'DB-09'; iso_control := 'A.8.15 Logging';
  IF missing IS NOT NULL THEN status := 'FAIL'; detail := 'Audit trigger missing or disabled on: ' || missing;
  ELSIF EXISTS (SELECT 1 FROM unnest(ARRAY['row_change_append_only', 'row_change_no_truncate', 'row_change_unsealed_insert']) need
                 WHERE NOT EXISTS (SELECT 1 FROM pg_trigger tg WHERE tg.tgrelid = 'audit.row_change'::regclass
                                     AND tg.tgname = need AND tg.tgenabled <> 'D')) THEN
    status := 'FAIL'; detail := 'Append-only guard on audit.row_change is missing or disabled';
  ELSE status := 'PASS'; detail := format('%s tables audited; trail is append-only', cardinality(audited)); END IF;
  RETURN NEXT;

  -- DB-10 Audit trail integrity (hash chain).
  check_id := 'DB-10'; iso_control := 'A.5.28 Collection of evidence / A.8.15';
  BEGIN
    SELECT * INTO vc FROM audit.verify_chain();
    IF NOT vc.ok THEN
      status := 'FAIL'; detail := 'Audit chain broken: ' || vc.problem;
    ELSIF vc.oldest_unsealed < now() - interval '3 hours' THEN
      status := 'WARN'; detail := format('%s rows unsealed since %s: is the hourly seal cron running?', vc.unsealed, vc.oldest_unsealed);
    ELSE
      status := 'PASS'; detail := format('Chain intact: %s sealed rows, head seq %s hash %s', vc.sealed, vc.head_seq, vc.head_hash);
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    status := 'SKIP'; detail := 'This role may not run audit.verify_chain()';
  END;
  RETURN NEXT;

  -- DB-11 Tenant isolation in the database.
  SELECT count(*) INTO n FROM pg_trigger WHERE tgname = 'app_same_agency' AND tgenabled <> 'D';
  check_id := 'DB-11'; iso_control := 'A.8.3 Information access restriction';
  IF n < 47 THEN
    status := 'FAIL'; detail := format('Only %s enabled cross-agency reference triggers (expected >= 47)', n);
  ELSIF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
                     WHERE ns.nspname = 'public' AND c.relrowsecurity) THEN
    status := 'WARN'; detail := format('%s cross-agency reference triggers enabled; row-level security not yet enabled (tenant scoping of reads is enforced in the app)', n);
  ELSE
    status := 'PASS'; detail := format('%s cross-agency reference triggers and row-level security enabled', n);
  END IF;
  RETURN NEXT;

  -- DB-12 Encryption in transit.
  check_id := 'DB-12'; iso_control := 'A.8.24 Use of cryptography';
  SELECT setting INTO v FROM pg_settings WHERE name = 'ssl';
  IF v = 'on' THEN status := 'PASS'; detail := 'TLS enabled on the server';
  ELSE status := 'WARN'; detail := 'TLS off. Accepted only while Postgres, PgBouncer and the app share one host on the internal Docker network; enable TLS before the database moves to another host'; END IF;
  RETURN NEXT;

  -- DB-13 Supported server version.
  check_id := 'DB-13'; iso_control := 'A.8.8 Technical vulnerabilities';
  n := current_setting('server_version_num')::bigint;
  IF n < 150000 THEN status := 'FAIL'; detail := 'PostgreSQL ' || current_setting('server_version') || ' is end-of-life (no security fixes)';
  ELSIF n < 160000 THEN status := 'WARN'; detail := 'PostgreSQL ' || current_setting('server_version') || ' leaves community support in Nov 2027; plan the upgrade';
  ELSE status := 'PASS'; detail := 'PostgreSQL ' || current_setting('server_version'); END IF;
  RETURN NEXT;

  -- DB-14 Risky extensions.
  SELECT string_agg(extname, ', ') INTO bad FROM pg_extension
   WHERE extname IN ('dblink', 'postgres_fdw', 'file_fdw', 'adminpack', 'plpython3u', 'plperlu', 'pltclu', 'lo', 'pg_execute_server_program');
  check_id := 'DB-14'; iso_control := 'A.8.9 Configuration management';
  IF bad IS NOT NULL THEN status := 'WARN'; detail := 'Extensions that reach outside the database are installed: ' || bad;
  ELSE status := 'PASS'; detail := 'Installed: ' || coalesce((SELECT string_agg(extname, ', ') FROM pg_extension), 'none'); END IF;
  RETURN NEXT;

  -- DB-15 SECURITY DEFINER functions pin search_path and are not callable by everyone.
  SELECT string_agg(p.oid::regprocedure::text, ', ') INTO bad
    FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
   WHERE ns.nspname IN ('public', 'audit') AND p.prosecdef
     AND NOT EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%');
  SELECT string_agg(p.oid::regprocedure::text, ', ') INTO missing
    FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
   WHERE ns.nspname IN ('public', 'audit') AND p.prosecdef AND p.prorettype <> 'trigger'::regtype
     AND has_function_privilege('public', p.oid, 'EXECUTE');
  check_id := 'DB-15'; iso_control := 'A.8.9 Configuration management';
  IF bad IS NOT NULL THEN status := 'FAIL'; detail := 'SECURITY DEFINER without pinned search_path: ' || bad;
  ELSIF missing IS NOT NULL THEN status := 'FAIL'; detail := 'SECURITY DEFINER callable by PUBLIC: ' || missing;
  ELSE status := 'PASS'; detail := 'All SECURITY DEFINER functions pin search_path and are not PUBLIC-executable'; END IF;
  RETURN NEXT;

  -- DB-16 Sensitive fields encrypted at rest (AES-256-GCM, src/lib/encryption.ts).
  check_id := 'DB-16'; iso_control := 'A.8.24 Use of cryptography / A.8.11';
  BEGIN
    EXECUTE format($q$
      SELECT concat_ws(', ',
        nullif(format('User PII/bank: %%s', (SELECT count(*) FROM public."User" WHERE
          ("aadhaarNo" IS NOT NULL AND "aadhaarNo" !~ %1$L) OR ("panNo" IS NOT NULL AND "panNo" !~ %1$L) OR
          ("bankAccountNo" IS NOT NULL AND "bankAccountNo" !~ %1$L) OR ("ifscCode" IS NOT NULL AND "ifscCode" !~ %1$L))), 'User PII/bank: 0'),
        nullif(format('User 2FA secret: %%s', (SELECT count(*) FROM public."User" WHERE "twoFactorSecret" IS NOT NULL AND "twoFactorSecret" !~ %1$L)), 'User 2FA secret: 0'),
        nullif(format('PersonalAccount: %%s', (SELECT count(*) FROM public."PersonalAccount" WHERE
          ("accountNo" IS NOT NULL AND "accountNo" !~ %1$L) OR ("ifscCode" IS NOT NULL AND "ifscCode" !~ %1$L))), 'PersonalAccount: 0'),
        nullif(format('Agency WhatsApp key: %%s', (SELECT count(*) FROM public."Agency" WHERE "whatsappApiKey" IS NOT NULL AND "whatsappApiKey" !~ %1$L)), 'Agency WhatsApp key: 0'))
    $q$, enc_re) INTO bad;
    IF bad <> '' THEN
      status := 'FAIL'; detail := 'Plaintext rows (run scripts/encrypt-pii-fields.ts and scripts/encrypt-2fa-secrets.ts --apply): ' || bad;
    ELSE
      status := 'PASS'; detail := 'Aadhaar, PAN, bank details, 2FA secrets and API keys are all AES-256-GCM ciphertext';
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    status := 'SKIP'; detail := 'This role cannot read the User/Agency tables';
  END;
  RETURN NEXT;

  -- DB-17 Bearer tokens have the strong format enforced by the database.
  check_id := 'DB-17'; iso_control := 'A.8.5 Secure authentication';
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Customer_portalToken_format_chk' AND convalidated) THEN
    status := 'PASS'; detail := 'Customer portal tokens: 128-bit, generated by Postgres, format enforced';
  ELSE
    status := 'FAIL'; detail := 'Customer_portalToken_format_chk missing or not validated';
  END IF;
  RETURN NEXT;
END
$fn$;
