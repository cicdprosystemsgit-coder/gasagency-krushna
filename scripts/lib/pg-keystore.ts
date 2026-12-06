/**
 * KeyStore over a plain pg client, for ops scripts (backfill, key operations) that run
 * outside the Next.js app. Same table and semantics as the Prisma store in src/lib/prisma.ts.
 */
import crypto from "crypto";
import fs from "fs";
import type pg from "pg";
import { configureKeyStore, type KeyClass, type TenantKeyRow } from "../../src/lib/server/crypto/keyring";

const KEY_COLS = `"agencyId", "keyClass", version, "wrappedKey", "wrappedBy", status`;

export function configurePgKeyStore(db: pg.Client): void {
  configureKeyStore({
    findActive: async (tenant: string, cls: KeyClass) =>
      (await db.query<TenantKeyRow>(
        `SELECT ${KEY_COLS} FROM "TenantKey" WHERE "agencyId" = $1 AND "keyClass" = $2 AND status = 'active' ORDER BY version DESC LIMIT 1`,
        [tenant, cls],
      )).rows[0] ?? null,
    findVersion: async (tenant: string, cls: KeyClass, version: number) =>
      (await db.query<TenantKeyRow>(
        `SELECT ${KEY_COLS} FROM "TenantKey" WHERE "agencyId" = $1 AND "keyClass" = $2 AND version = $3`,
        [tenant, cls, version],
      )).rows[0] ?? null,
    insertIfAbsent: async (r) => {
      await db.query(
        `INSERT INTO "TenantKey"(id, "agencyId", "keyClass", version, "wrappedKey", "wrappedBy")
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT ("agencyId", "keyClass", version) DO NOTHING`,
        [crypto.randomUUID(), r.agencyId, r.keyClass, r.version, r.wrappedKey, r.wrappedBy],
      );
    },
  });
}

/**
 * pg client options for ops scripts: DATABASE_URL plus, when DB_TLS_CA_FILE is set (the
 * migrate container), TLS verified against the private DB CA, as the app does.
 */
export function pgClientConfig(): pg.ClientConfig {
  const ca = process.env.DB_TLS_CA_FILE;
  return {
    connectionString: process.env.DATABASE_URL,
    application_name: "gasagency_ops",
    ...(ca ? { ssl: { ca: fs.readFileSync(ca, "utf8"), rejectUnauthorized: true } } : {}),
  };
}
