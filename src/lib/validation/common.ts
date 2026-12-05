/**
 * Shared validation primitives (Phase 2 of docs/SECURITY_HARDENING_PLAN.md).
 *
 * Isomorphic: import these schemas in BOTH the client form and the server
 * action so the rules (and messages) stay identical. The server-side parse is
 * the one that counts — the client copy is only for UX.
 */
import { z } from "zod";

/** Max single amount accepted anywhere (₹1 crore). */
export const MAX_AMOUNT = 10_000_000;
export const MAX_QTY = 100_000;

/** Round to paise to avoid float artefacts (0.1 + 0.2). */
export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Non-negative money amount (coerces "123.45" from FormData). */
export const money = z.coerce
  .number({ message: "Enter a valid amount" })
  .finite("Enter a valid amount")
  .min(0, "Amount cannot be negative")
  .max(MAX_AMOUNT, "Amount is too large")
  .transform(round2);

/** Strictly positive money amount. */
export const positiveMoney = z.coerce
  .number({ message: "Enter a valid amount" })
  .finite("Enter a valid amount")
  .gt(0, "Amount must be greater than 0")
  .max(MAX_AMOUNT, "Amount is too large")
  .transform(round2);

/** Whole-number quantity ≥ 0. */
export const qty = z.coerce
  .number({ message: "Enter a valid quantity" })
  .int("Quantity must be a whole number")
  .min(0, "Quantity cannot be negative")
  .max(MAX_QTY, "Quantity is too large");

/** Whole-number quantity ≥ 1. */
export const positiveQty = qty.refine((n) => n >= 1, "Quantity must be at least 1");

/** Database id (cuid / uuid style) supplied by the client. */
export const id = z
  .string({ message: "Required" })
  .trim()
  .min(1, "Required")
  .max(64, "Invalid id")
  .regex(/^[A-Za-z0-9_-]+$/, "Invalid id");

export const optionalId = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : v),
  id.nullable()
);

/** Trimmed text with a max length; strips ASCII control characters. */
export const text = (max: number, label = "Text") =>
  z
    .string()
    .transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim())
    .pipe(z.string().max(max, `${label} must be at most ${max} characters`));

/** Optional text: "" / null / undefined → null. */
export const optionalText = (max: number, label = "Text") =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? null : v),
    text(max, label).nullable()
  );

/** Indian 10-digit mobile number (optional +91 / 0 prefix accepted). */
export const phone = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s-]/g, "").replace(/^(\+91|0)/, ""))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile number"));

export const gstin = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, "Enter a valid GSTIN");

export const pincode = z.string().trim().regex(/^[1-9]\d{5}$/, "Enter a valid 6-digit pincode");

/**
 * Business date: a parseable date, not more than 1 day in the future and not
 * older than ~5 years. "" / missing → today.
 */
export const businessDate = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? new Date() : v),
  z.coerce
    .date({ message: "Enter a valid date" })
    .refine((d) => d.getTime() <= Date.now() + 24 * 60 * 60 * 1000, "Date cannot be in the future")
    .refine(
      (d) => d.getTime() >= Date.now() - 5 * 365 * 24 * 60 * 60 * 1000,
      "Date is too far in the past"
    )
);

/**
 * Structural bounds for large JSON payloads (closings, verification reports)
 * whose fields are recomputed/clamped by the action itself: rejects
 * NaN/Infinity and out-of-range numbers, oversized strings/arrays and deep
 * nesting before any business logic runs. Returns an error message or null.
 */
export function payloadBoundsError(
  value: unknown,
  opts: { maxDepth?: number; maxArray?: number; maxString?: number; maxNumber?: number } = {}
): string | null {
  const { maxDepth = 6, maxArray = 500, maxString = 5000, maxNumber = MAX_AMOUNT } = opts;
  const walk = (v: unknown, depth: number, path: string): string | null => {
    if (depth > maxDepth) return `${path || "payload"}: too deeply nested`;
    if (typeof v === "number") {
      if (!Number.isFinite(v)) return `${path}: must be a valid number`;
      if (Math.abs(v) > maxNumber) return `${path}: value is too large`;
      return null;
    }
    if (typeof v === "string") return v.length > maxString ? `${path}: text is too long` : null;
    if (Array.isArray(v)) {
      if (v.length > maxArray) return `${path}: too many items`;
      for (let i = 0; i < v.length; i++) {
        const e = walk(v[i], depth + 1, `${path}[${i}]`);
        if (e) return e;
      }
      return null;
    }
    if (v && typeof v === "object") {
      const entries = Object.entries(v);
      if (entries.length > 200) return `${path || "payload"}: too many fields`;
      for (const [k, child] of entries) {
        const e = walk(child, depth + 1, path ? `${path}.${k}` : k);
        if (e) return e;
      }
    }
    return null;
  };
  return walk(value, 0, "");
}

/** Parse JSON then apply `payloadBoundsError`. */
export function parseBoundedJson(
  raw: unknown,
  opts?: Parameters<typeof payloadBoundsError>[1]
): { ok: true; value: unknown } | { ok: false; error: string } {
  if (typeof raw !== "string" || raw.length > 2_000_000) return { ok: false, error: "Invalid request payload" };
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Invalid request payload" };
  }
  const err = payloadBoundsError(value, opts);
  return err ? { ok: false, error: err } : { ok: true, value };
}

/** Optional non-negative number field from a JSON payload; error string if invalid. */
export function nonNegativeFieldError(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const v = obj[k];
    if (v === undefined || v === null || v === "") continue;
    const n = Number(v);
    if (!Number.isFinite(n)) return `${k}: must be a valid number`;
    if (n < 0) return `${k}: cannot be negative`;
    if (n > MAX_AMOUNT) return `${k}: value is too large`;
  }
  return null;
}

/** Convert a FormData into a plain object (last value wins). */
export function formDataToObject(fd: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  fd.forEach((v, k) => {
    if (typeof v === "string") out[k] = v;
  });
  return out;
}

/** First human-readable validation message from a Zod error. */
export function firstError(err: z.ZodError): string {
  const issue = err.issues[0];
  if (!issue) return "Invalid input";
  const field = issue.path.length ? `${issue.path.join(".")}: ` : "";
  return `${field}${issue.message}`;
}

/** Per-field errors for forms ({ fieldName: message }). */
export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join(".") || "_form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
