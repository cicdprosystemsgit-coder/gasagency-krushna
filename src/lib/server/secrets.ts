// No "server-only" marker: also used by ops scripts (scripts/encrypt-backfill-v2.ts) run with tsx.
import fs from "fs";
import crypto from "crypto";

/**
 * Reads a secret from `NAME`, or from the file named by `NAME_FILE` (Docker secrets,
 * mounted at /run/secrets/...). A file wins over the environment so secrets can be moved
 * out of `.env.production` (docs/DB_ENCRYPTION_PLAN.md, Phase C) without code changes.
 */
export function readSecret(name: string): string | undefined {
  const file = process.env[`${name}_FILE`];
  if (file) {
    try {
      return fs.readFileSync(file, "utf8").trim() || undefined;
    } catch {
      throw new Error(`${name}_FILE is set but ${file} cannot be read`);
    }
  }
  const v = process.env[name]?.trim();
  return v || undefined;
}

export const isProduction = () => process.env.NODE_ENV === "production";

/**
 * A 32-byte key from a 64-hex secret. Outside production a missing key falls back to a
 * fixed, clearly insecure development key so local dev and tests run without setup;
 * production fails closed.
 */
export function readHexKey(name: string): Buffer {
  const v = readSecret(name);
  if (v && /^[0-9a-fA-F]{64}$/.test(v)) return Buffer.from(v, "hex");
  if (v) throw new Error(`${name} must be 64 hex characters (openssl rand -hex 32)`);
  if (isProduction()) throw new Error(`${name} is not set (required in production)`);
  return crypto.createHash("sha256").update(`gasagency-insecure-dev-key:${name}`).digest();
}
