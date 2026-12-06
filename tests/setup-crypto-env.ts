// Imported first by tests/field-encryption.test.ts and tests/security-runtime.test.ts.
import crypto from "node:crypto";
import "dotenv/config";

// Tests never run as production: they use the built-in insecure development root keys
// (src/lib/server/secrets.ts readHexKey) instead of real MASTER_KEY_* values.
(process.env as Record<string, string>).NODE_ENV = "test";
for (const k of ["MASTER_KEY_DATA", "MASTER_KEY_SECRETS", "MASTER_KEY_INDEX", "PIN_PEPPER", "REFRESH_TOKEN_HMAC_KEY", "KEY_PROVIDER"]) {
  delete process.env[k];
}
process.env.ENCRYPTION_KEY ??= crypto.randomBytes(32).toString("hex"); // legacy v1 key
export const TEST_STARTED_AT = new Date();
