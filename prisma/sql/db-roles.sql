-- Least-privilege database roles (Phase 3, item 6 of docs/SECURITY_HARDENING_PLAN.md).
--
-- NOT a Prisma migration: run once by hand as a superuser, after `prisma migrate deploy`:
--
--   psql "$SUPERUSER_URL" \
--     -v migrator_pw=... -v app_pw=... -v readonly_pw=... \
--     -v db=gasagency -f prisma/sql/db-roles.sql
--
-- Afterwards:
--   * the app (Next.js, PgBouncer, Inngest)  → DATABASE_URL with gas_app
--   * `prisma migrate deploy` in CI/deploy    → gas_migrator (owns every table)
--   * backups / reporting                     → gas_readonly
--
-- gas_app can read and write rows but cannot run DDL, cannot drop or disable triggers
-- (it does not own the tables), and cannot change or delete the audit trail
-- (audit.row_change is written only through the SECURITY DEFINER trigger function).
-- Re-runnable: roles are created only when missing; grants are idempotent.

\set ON_ERROR_STOP on

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gas_migrator') THEN CREATE ROLE gas_migrator LOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gas_app')      THEN CREATE ROLE gas_app LOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gas_readonly') THEN CREATE ROLE gas_readonly LOGIN; END IF;
END $$;

ALTER ROLE gas_migrator PASSWORD :'migrator_pw';
ALTER ROLE gas_app      PASSWORD :'app_pw'      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
ALTER ROLE gas_readonly PASSWORD :'readonly_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

-- Nobody but the migrator creates objects.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON DATABASE :db FROM PUBLIC;
GRANT CONNECT ON DATABASE :db TO gas_migrator, gas_app, gas_readonly;
GRANT ALL ON SCHEMA public, audit TO gas_migrator;

-- The migrator owns every table, sequence and function (needed for ALTER in migrations).
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT n.nspname, c.relname, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname IN ('public', 'audit') AND c.relkind IN ('r', 'S', 'v', 'm', 'p')
             -- sequences owned by a column follow their table
             AND NOT (c.relkind = 'S' AND EXISTS (SELECT 1 FROM pg_depend d
                      WHERE d.objid = c.oid AND d.deptype IN ('a', 'i'))) LOOP
    EXECUTE format('ALTER %s %I.%I OWNER TO gas_migrator',
      CASE r.relkind WHEN 'S' THEN 'SEQUENCE' WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW' ELSE 'TABLE' END,
      r.nspname, r.relname);
  END LOOP;
  FOR r IN SELECT p.oid::regprocedure AS fn FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname IN ('public', 'audit')
             AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e') LOOP
    EXECUTE format('ALTER FUNCTION %s OWNER TO gas_migrator', r.fn);
  END LOOP;
END $$;
ALTER SCHEMA audit OWNER TO gas_migrator;

-- App: DML on application tables, nothing on the audit table.
GRANT USAGE ON SCHEMA public TO gas_app, gas_readonly;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO gas_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO gas_app;
REVOKE ALL ON SCHEMA audit FROM gas_app;
REVOKE ALL ON ALL TABLES IN SCHEMA audit FROM gas_app;
REVOKE ALL ON _prisma_migrations FROM gas_app;

-- Read-only: everything, including the audit trail.
GRANT SELECT ON ALL TABLES IN SCHEMA public TO gas_readonly;
GRANT USAGE ON SCHEMA audit TO gas_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA audit TO gas_readonly;

-- Tables created by future migrations get the same grants automatically.
ALTER DEFAULT PRIVILEGES FOR ROLE gas_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO gas_app;
ALTER DEFAULT PRIVILEGES FOR ROLE gas_migrator IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO gas_app;
ALTER DEFAULT PRIVILEGES FOR ROLE gas_migrator IN SCHEMA public
  GRANT SELECT ON TABLES TO gas_readonly;
