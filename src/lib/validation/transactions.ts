/**
 * Shared schemas for office transactions and payment receipts.
 * Used by the server actions (enforcement); client forms may import them for UX.
 */
import { z } from "zod";
import { businessDate, optionalId, optionalText, positiveMoney, positiveQty, round2 } from "./common";

export const TRANSACTION_TYPES = [
  "NEW_CONNECTION", "REGULATOR", "REGULATOR_REPLACE", "PIPE", "OTHER", "CYLINDER_REFILL",
] as const;

/** Regulator serial numbers: letters, digits, dash, slash, space. */
const serialNo = z
  .string()
  .trim()
  .max(60, "Serial number is too long")
  .regex(/^[A-Za-z0-9/\- ]*$/, "Serial number contains invalid characters");

const optionalSerial = z.preprocess((v) => (v === "" || v == null ? null : v), serialNo.nullable());

export const OfficeTransactionSchema = z
  .object({
    type: z.preprocess((v) => v || "OTHER", z.enum(TRANSACTION_TYPES, { message: "Select a valid transaction type" })),
    inventoryId: optionalId,
    customerId: optionalId,
    // Defaults mirror the form: blank qty → 1.
    qty: z.preprocess((v) => (v === "" || v == null ? 1 : v), positiveQty),
    unitRate: positiveMoney,
    // Free text: CASH / ONLINE / CREDIT or a named payment app ("Others").
    paymentMode: z.preprocess(
      (v) => v || "CASH",
      z.string().trim().min(1).max(40, "Payment mode is too long")
    ),
    description: optionalText(500, "Description"),
    remarks: optionalText(500, "Remarks"),
    date: businessDate,
    regulatorNo: optionalSerial,
    oldRegulatorNo: optionalSerial,
    newRegulatorNo: optionalSerial,
  })
  .superRefine((v, ctx) => {
    if ((v.type === "REGULATOR" || v.type === "REGULATOR_REPLACE") && !v.customerId) {
      ctx.addIssue({ code: "custom", path: ["customerId"], message: "Customer selection is mandatory for Regulator transactions." });
    }
    if (v.type === "REGULATOR" && !v.regulatorNo) {
      ctx.addIssue({ code: "custom", path: ["regulatorNo"], message: "Regulator Serial Number is required." });
    }
    if (v.type === "REGULATOR_REPLACE") {
      if (!v.oldRegulatorNo) ctx.addIssue({ code: "custom", path: ["oldRegulatorNo"], message: "Returned (Old) Regulator Serial Number is required." });
      if (!v.newRegulatorNo) ctx.addIssue({ code: "custom", path: ["newRegulatorNo"], message: "New Regulator Serial Number is required." });
      if (v.oldRegulatorNo && v.oldRegulatorNo === v.newRegulatorNo) {
        ctx.addIssue({ code: "custom", path: ["newRegulatorNo"], message: "New regulator must differ from the returned one." });
      }
    }
    if (v.paymentMode.toUpperCase() === "CREDIT" && !v.customerId) {
      ctx.addIssue({ code: "custom", path: ["customerId"], message: "Select a customer for a credit (udhaari) sale." });
    }
  });
export type OfficeTransactionInput = z.input<typeof OfficeTransactionSchema>;

export const PaymentReceiptSchema = z.object({
  customerId: z.string().trim().min(1, "Customer is required").max(64).regex(/^[A-Za-z0-9_-]+$/, "Invalid customer"),
  amount: positiveMoney,
  // CASH or a named app (PhonePe / GPay / Paytm / "Others" free text).
  paymentMode: z.string().trim().min(1, "Payment mode is required").max(40, "Payment mode is too long"),
  utrNo: optionalText(60, "UTR / reference number"),
  date: businessDate,
  notes: optionalText(500, "Notes"),
});
export type PaymentReceiptInput = z.input<typeof PaymentReceiptSchema>;

export const CompanyPaymentSchema = z.object({
  date: z.coerce.date({ message: "Date is required" })
    .refine((d) => d.getTime() <= Date.now() + 31 * 24 * 60 * 60 * 1000, "Date is too far in the future")
    .refine((d) => d.getTime() >= Date.now() - 10 * 365 * 24 * 60 * 60 * 1000, "Date is too far in the past"),
  amount: positiveMoney,
  paymentMode: z.preprocess((v) => v || "NEFT", z.string().trim().max(40, "Payment mode is too long")),
  referenceNo: optionalText(80, "Reference number"),
  invoiceNo: optionalText(80, "Invoice number"),
  productId: z.preprocess((v) => (v === "NONE" ? null : v), optionalId),
  qtyCylinders: z.preprocess(
    (v) => (v === "" || v == null ? null : v),
    z.coerce.number().int("Quantity must be a whole number").min(0, "Quantity cannot be negative").max(100_000).nullable()
  ),
  oilCompany: optionalText(80, "Oil company"),
  description: optionalText(500, "Description"),
});

/** Server-computed amount — the client-sent `amount` is ignored. */
export const officeTransactionAmount = (qty: number, unitRate: number) => round2(qty * unitRate);
