-- Run AFTER scripts/encrypt-backfill-v2.ts --apply reports 0 rows everywhere
-- (docs/DB_ENCRYPTION_PLAN.md, Phase D step 7). As gas_migrator (the table owner):
--
--   psql "$MIGRATE_DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/enforce-encryption-constraints.sql
--
-- From then on the database itself refuses plaintext in every Level 3–5 column, even from
-- a manual SQL edit. Idempotent. audit.security_posture() DB-16 checks all 13 exist.

\set ON_ERROR_STOP on

DO $$
DECLARE
  spec text[][] := ARRAY[
    ['Customer', 'phone'], ['Customer', 'address'], ['Customer', 'email'], ['Customer', 'contactPerson'],
    ['User', 'phone'], ['User', 'aadhaarNo'], ['User', 'panNo'], ['User', 'bankAccountNo'], ['User', 'ifscCode'],
    ['User', 'twoFactorSecret'],
    ['PersonalAccount', 'accountNo'], ['PersonalAccount', 'ifscCode'],
    ['Agency', 'whatsappApiKey']];
  i int;
  t text;
  c text;
  con text;
BEGIN
  FOR i IN 1 .. array_length(spec, 1) LOOP
    t := spec[i][1];
    c := spec[i][2];
    con := format('%s_%s_encrypted_chk', t, c);
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = con) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%I IS NULL OR %I LIKE %L) NOT VALID',
                     t, con, c, c, 'v2:%');
    END IF;
    -- Fails (and names the column) if any plaintext is left: run the backfill first.
    EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', t, con);
  END LOOP;
END $$;
