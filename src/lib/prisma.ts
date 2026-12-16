import { PrismaClient } from "@/generated/prisma";
import { PrismaPg } from "@prisma/adapter-pg";
import fs from "fs";
import { Pool } from "pg";
import { configureKeyStore, type KeyClass } from "@/lib/server/crypto/keyring";
import { fieldEncryptionExtension, type BaseClient } from "@/lib/server/crypto/prisma-encryption";
import { AGENCY_ACCESS_SELECT, subscriptionLockExtension } from "@/lib/server/subscription-lock-extension";

function createBaseClient() {
  // Explicit pg.Pool prevents unlimited DB connections under concurrent load.
  // DB_POOL_MAX: tune per VPS RAM (default 10; each conn ~5-10 MB on Postgres).
  // PgBouncer sits upstream; connection_limit=1 in DATABASE_URL is intentional.
  // TLS (docs/DB_ENCRYPTION_PLAN.md Phase B): with DB_TLS_CA_FILE set, the connection must be
  // TLS and PgBouncer's certificate must chain to the private CA and match the host name.
  // (An sslmode in DATABASE_URL overrides this, as node-postgres gives the URL precedence.)
  const caFile = process.env.DB_TLS_CA_FILE;
  const ssl = caFile ? { ca: fs.readFileSync(caFile, "utf8"), rejectUnauthorized: true } : undefined;
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL!,
    ssl,
    application_name: "gasagency_app",
    max: parseInt(process.env.DB_POOL_MAX ?? "10"),
    idleTimeoutMillis: 30_000,       // release idle connections after 30 s
    connectionTimeoutMillis: 5_000,  // throw if no connection available in 5 s
    allowExitOnIdle: false,          // keep pool alive across requests
  });

  const adapter = new PrismaPg(pool);

  return new PrismaClient({
    adapter,
    log: [{ emit: "stdout", level: "warn" }, { emit: "stdout", level: "error" }],
  } as ConstructorParameters<typeof PrismaClient>[0]);
}

/**
 * The app's client: the base client plus transparent multi-level field encryption
 * (docs/DB_ENCRYPTION_PLAN.md). The base client is used only for the wrapped-key store and
 * the extension's tenant lookups.
 */
function createPrismaClient() {
  const base = createBaseClient();
  configureKeyStore({
    findActive: (tenant: string, keyClass: KeyClass) =>
      base.tenantKey.findFirst({ where: { agencyId: tenant, keyClass, status: "active" }, orderBy: { version: "desc" } }),
    findVersion: (tenant: string, keyClass: KeyClass, version: number) =>
      base.tenantKey.findUnique({ where: { agencyId_keyClass_version: { agencyId: tenant, keyClass, version } } }),
    insertIfAbsent: async (row) => {
      await base.tenantKey.createMany({ data: [row], skipDuplicates: true });
    },
  });
  return base
    .$extends(fieldEncryptionExtension(base as unknown as BaseClient))
    // Subscription read-only lock backstop (docs/SUBSCRIPTION_LOCK_PLAN.md §4.2). The lookup
    // uses the base client: a read, never intercepted, and free of the encryption layer.
    .$extends(
      subscriptionLockExtension((agencyId) =>
        base.agency.findUnique({ where: { id: agencyId }, select: AGENCY_ACCESS_SELECT })
      )
    );
}

type AppPrismaClient = ReturnType<typeof createPrismaClient>;

// Production: singleton — one pool per process.
// Development: fresh client on each HMR reload.
let prisma: AppPrismaClient;

if (process.env.NODE_ENV === "production") {
  const g = globalThis as unknown as { __prisma?: AppPrismaClient };
  g.__prisma ??= createPrismaClient();
  prisma = g.__prisma;
} else {
  prisma = createPrismaClient();
}

export { prisma };
