/**
 * Shared schema for customer create / update.
 *
 * Phone and GSTIN are validated leniently (format/length, no normalisation) so
 * existing records with landlines or legacy formats can still be edited, and
 * the phone uniqueness constraint keeps working on the stored form.
 */
import { z } from "zod";
import { optionalText, text } from "./common";

export const CUSTOMER_TYPES = ["DOMESTIC", "COMMERCIAL"] as const;

const required = (max: number, label: string, message = `${label} is required`) =>
  text(max, label).pipe(z.string().min(1, message));

export const customerPhone = z
  .string({ message: "Phone number is required" })
  .trim()
  .min(1, "Phone number is required")
  .max(20, "Phone number is too long")
  .regex(/^\+?[0-9][0-9 -]{5,18}$/, "Enter a valid phone number");

export const CustomerSchema = z.object({
  name: required(120, "Name"),
  phone: customerPhone,
  type: z.preprocess((v) => (v === "" || v == null ? "DOMESTIC" : v), z.enum(CUSTOMER_TYPES)),
  address: optionalText(500, "Address"),
  areaRoute: optionalText(120, "Area / route"),
  customerCode: optionalText(60, "Consumer number"),
  email: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || null : v ?? null),
    z.email("Enter a valid email address").max(254).nullable()
  ),
  gstNumber: z.preprocess(
    (v) => (typeof v === "string" ? v.trim().toUpperCase() || null : v ?? null),
    z.string().regex(/^[0-9A-Z]{15}$/, "GST number must be 15 letters/digits").nullable()
  ),
  contactPerson: optionalText(120, "Contact person"),
  businessType: optionalText(80, "Business type"),
});

export type CustomerInput = z.infer<typeof CustomerSchema>;

/** Type-specific required fields (same rules as the form). */
export function customerRuleError(type: (typeof CUSTOMER_TYPES)[number], c: CustomerInput): string | null {
  if (type === "COMMERCIAL") {
    if (!c.businessType) return "Business Type is required for commercial customers.";
    if (!c.address) return "Address is required for commercial customers.";
    if (!c.customerCode) return "Consumer Number is required.";
  } else {
    if (!c.address) return "Address is required.";
    if (!c.customerCode) return "Consumer Number is required.";
  }
  return null;
}
