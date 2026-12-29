import { z } from "zod";
import { id as idSchema, optionalId, optionalText, positiveMoney, text } from "./common";
import { UPI_ID_REGEX, UTR_REGEX, normalizeUpiId, normalizeUtrNo } from "../upi";

export const UPI_PROVIDER_OPTIONS = [
  "PhonePe Business",
  "Paytm Business",
  "GPay Business",
  "BharatPe",
  "Bank UPI",
  "UPI",
] as const;

export const upiIdSchema = z
  .string({ message: "UPI ID is required" })
  .trim()
  .min(5, "Enter a valid UPI ID (e.g. agency@okaxis)")
  .max(255, "UPI ID is too long")
  .regex(UPI_ID_REGEX, "Enter a valid UPI ID (e.g. agency@okaxis or merchant@ybl)")
  .transform(normalizeUpiId);

export const optionalUpiIdSchema = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : v),
  upiIdSchema.nullable()
);

export const utrNoSchema = z
  .string()
  .transform((v) => normalizeUtrNo(v))
  .pipe(
    z
      .string()
      .min(6, "UTR / Ref number must be at least 6 characters")
      .max(35, "UTR / Ref number must be at most 35 characters")
      .regex(UTR_REGEX, "UTR / Ref number may only contain letters and numbers")
  );

export const optionalUtrNoSchema = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : v),
  utrNoSchema.nullable()
);

export const AgencyUpiSettingsSchema = z.object({
  upiId: optionalUpiIdSchema,
  upiMerchantName: optionalText(60, "Merchant display name"),
  upiQrEnabled: z.boolean(),
});

export const UpiGlobalPolicySchema = z.object({
  upiQrEnabled: z.boolean(),
  upiFallbackToDefault: z.boolean(),
});

export const AgencyUpiAccountSchema = z.object({
  label: text(60, "Account label").refine((s) => s.length >= 2, "Account label must be at least 2 characters"),
  upiId: upiIdSchema,
  merchantName: text(60, "Merchant display name").refine(
    (s) => s.length >= 2,
    "Merchant display name must be at least 2 characters"
  ),
  provider: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? "UPI" : v),
    z.string().trim().min(1).max(40, "Provider name is too long")
  ),
  linkedPersonalAccountId: optionalId,
  isDefault: z.boolean().default(false),
  isActive: z.boolean().default(true),
  notes: optionalText(250, "Notes"),
});

export const UpdateAgencyUpiAccountSchema = AgencyUpiAccountSchema.extend({
  id: idSchema,
});

export const AssignDeliveryBoyUpiSchema = z
  .object({
    userId: idSchema,
    upiAccountIds: z.array(idSchema).max(20, "Too many UPI accounts selected"),
    primaryUpiAccountId: optionalId,
  })
  .superRefine((val, ctx) => {
    const uniqueIds = new Set(val.upiAccountIds);
    if (val.primaryUpiAccountId && uniqueIds.size > 0 && !uniqueIds.has(val.primaryUpiAccountId)) {
      ctx.addIssue({
        code: "custom",
        path: ["primaryUpiAccountId"],
        message: "Primary UPI account must be one of the assigned accounts.",
      });
    }
  });

export const CreateUpiPaymentRequestSchema = z.object({
  amount: positiveMoney,
  customerId: optionalId,
  upiAccountId: optionalId,
  paymentApp: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? "UPI" : v),
    z.string().trim().min(1).max(40, "Payment app is too long")
  ),
  note: optionalText(120, "Payment note"),
});

export const ConfirmUpiPaymentRequestSchema = z.object({
  requestId: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, "Invalid payment request"),
  utrNo: optionalUtrNoSchema,
  paymentApp: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : v),
    z.string().trim().min(1).max(40).optional()
  ),
});
