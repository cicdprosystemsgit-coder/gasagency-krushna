/**
 * Input bounds for delivery record forms (single + multi-customer).
 *
 * The cash / credit split logic stays in deliveries.ts; this schema makes sure
 * every number feeding it is a finite, non-negative value in range (a negative
 * cash/credit amount would otherwise reduce a customer's udhaari balance), the
 * date is sane, and proof photo links point to our Cloudinary storage.
 */
import { z } from "zod";
import { businessDate, MAX_AMOUNT, MAX_QTY, optionalId } from "./common";
import { optionalUtrNoSchema } from "./upi";

const blank = (v: unknown) => (v === "" || v == null ? undefined : v);

const qtyField = z.preprocess(
  blank,
  z.coerce.number().int("Quantity must be a whole number").min(0, "Quantity cannot be negative").max(MAX_QTY).optional()
);
const amountField = z.preprocess(
  blank,
  z.coerce.number().finite("Enter a valid amount").min(0, "Amount cannot be negative").max(MAX_AMOUNT, "Amount is too large").optional()
);
const proofUrl = z.preprocess(
  blank,
  z
    .string()
    .max(500)
    .refine((u) => {
      try {
        const url = new URL(u);
        return url.protocol === "https:" && (url.hostname === "res.cloudinary.com" || url.hostname.endsWith(".cloudinary.com"));
      } catch {
        return false;
      }
    }, "Invalid proof photo link")
    .optional()
);

export const DeliveryFormSchema = z.object({
  deliveredQty: qtyField,
  returnedQty: qtyField,
  pendingQty: qtyField,
  cashCollected: amountField,
  creditAmount: amountField,
  extraCharges: amountField,
  pendingAmount: amountField,
  paymentMode: z.preprocess(blank, z.string().trim().max(40, "Payment mode is too long").optional()),
  partialCollectionMode: z.preprocess(blank, z.string().trim().max(40).optional()),
  notes: z.preprocess(blank, z.string().max(1000, "Notes must be at most 1000 characters").optional()),
  date: businessDate,
  paymentReceiptUrl: proofUrl,
  customerCardUrl: proofUrl,
  additionalImageUrl: proofUrl,
  utrNo: optionalUtrNoSchema,
  upiAccountId: optionalId,
});
