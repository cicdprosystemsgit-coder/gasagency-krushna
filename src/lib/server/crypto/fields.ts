import type { FieldClass } from "./field-crypto";

/**
 * Which columns are field-encrypted, at which level (docs/DB_ENCRYPTION_PLAN.md §4).
 *   contact     Level 3 — decrypted on read for anyone who can read the row
 *   restricted  Level 4 — decrypted then MASKED on read, unless inside withPiiReveal()
 *   secrets     Level 5 — double-encrypted; reads return ciphertext, use openSecret()
 *
 * Keep in sync with: the app_cipher_tenant triggers (migration 20261206120000), the
 * backfill (scripts/encrypt-backfill-v2.ts), audit.security_posture() DB-16 and
 * scripts/enforce-encryption-constraints.sql.
 */
export const ENCRYPTED_FIELDS: Record<string, Record<string, FieldClass>> = {
  Customer: { phone: "contact", address: "contact", email: "contact", contactPerson: "contact" },
  User: {
    phone: "contact",
    aadhaarNo: "restricted",
    panNo: "restricted",
    bankAccountNo: "restricted",
    ifscCode: "restricted",
    twoFactorSecret: "secrets",
  },
  PersonalAccount: { accountNo: "restricted", ifscCode: "restricted" },
  Agency: { whatsappApiKey: "secrets" },
};

/**
 * Blind-index column for an encrypted column, and how to tokenize it. scope "agency" uses
 * the row's agency index key; "platform" uses one platform-wide key — needed for User.phone
 * because PIN login looks a user up by phone before it knows their agency.
 */
export const BLIND_INDEXES: Record<
  string,
  Record<string, { column: string; kind: "phone" | "address"; scope: "agency" | "platform" }>
> = {
  Customer: {
    phone: { column: "phoneIdx", kind: "phone", scope: "agency" },
    address: { column: "addressIdx", kind: "address", scope: "agency" },
  },
  User: { phone: { column: "phoneIdx", kind: "phone", scope: "platform" } },
};

/** Field names whose values are masked (Level 4) wherever they appear in a result. */
export const RESTRICTED_FIELD_NAMES = new Set(
  Object.values(ENCRYPTED_FIELDS).flatMap((f) => Object.entries(f).filter(([, c]) => c === "restricted").map(([n]) => n)),
);

/** Field names that may hold legacy v1 ciphertext from src/lib/encryption.ts. */
export const ENCRYPTED_FIELD_NAMES = new Set(Object.values(ENCRYPTED_FIELDS).flatMap((f) => Object.keys(f)));
