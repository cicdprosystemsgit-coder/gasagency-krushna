/**
 * Shared schemas for personal / agency account transactions and transfers.
 */
import { z } from "zod";
import { id, money, optionalText, positiveMoney, text } from "./common";

export const PERSONAL_TXN_TYPES = [
  "INCOME", "EXPENSE", "PAID_TO", "RECEIVED_FROM", "UDHAARI_GIVEN", "UDHAARI_RECEIVED",
  "TRANSFER_OUT", "TRANSFER_IN", "AGENCY_DEPOSIT", "AGENCY_WITHDRAWAL",
] as const;

/** Transfers must go through addTransfer (atomic double entry), never a single entry. */
export const SINGLE_ENTRY_TXN_TYPES = PERSONAL_TXN_TYPES.filter(
  (t) => t !== "TRANSFER_OUT" && t !== "TRANSFER_IN"
) as Exclude<(typeof PERSONAL_TXN_TYPES)[number], "TRANSFER_OUT" | "TRANSFER_IN">[];

/** Account ledger dates: valid, within ±10 years (historic entries are allowed). */
const ledgerDate = z.coerce
  .date({ message: "Enter a valid date" })
  .refine((d) => Math.abs(d.getTime() - Date.now()) <= 10 * 365 * 24 * 60 * 60 * 1000, "Date is out of range");

const tags = z.preprocess(
  (v) => (v == null ? [] : v),
  z.array(z.string().trim().min(1).max(40)).max(20, "Too many tags")
);

export const AddTransactionSchema = z.object({
  accountId: id,
  date: ledgerDate,
  type: z.enum(SINGLE_ENTRY_TXN_TYPES as [string, ...string[]], {
    message: "Invalid transaction type (use Transfer for moving money between accounts)",
  }),
  amount: positiveMoney,
  description: text(500, "Description").pipe(z.string().min(1, "Description is required")),
  partyName: optionalText(120, "Party name"),
  partyPhone: optionalText(20, "Party phone"),
  paymentMode: optionalText(40, "Payment mode"),
  referenceNo: optionalText(80, "Reference number"),
  tags,
  notes: optionalText(1000, "Notes"),
});

export const TransferSchema = z.object({
  fromAccountId: id,
  toAccountId: id,
  amount: positiveMoney,
  date: ledgerDate,
  description: optionalText(500, "Description"),
  paymentMode: optionalText(40, "Payment mode"),
  referenceNo: optionalText(80, "Reference number"),
  notes: optionalText(1000, "Notes"),
});

/** Edit: every field optional, but each one present must be valid. */
export const EditTransactionSchema = z.object({
  date: ledgerDate.optional(),
  amount: positiveMoney.optional(),
  description: text(500, "Description").pipe(z.string().min(1, "Description is required")).optional(),
  partyName: z.string().max(120).optional(),
  partyPhone: z.string().max(20).optional(),
  paymentMode: z.string().max(40).optional(),
  referenceNo: z.string().max(80).optional(),
  tags: tags.optional(),
  notes: z.string().max(1000).optional(),
});

export const PERSONAL_ACCOUNT_TYPES = ["BANK", "CASH", "UPI", "WALLET", "CREDIT_CARD", "OTHER"] as const;

export const PersonalAccountSchema = z.object({
  name: text(80, "Account name").pipe(z.string().min(1, "Account name is required")),
  accountType: z.enum(PERSONAL_ACCOUNT_TYPES, { message: "Invalid account type" }),
  bankName: optionalText(80, "Bank name"),
  accountNo: z.preprocess(
    (v) => (v === "" || v == null ? null : String(v).trim()),
    z.string().max(32, "Account number is too long").regex(/^[A-Za-z0-9 -]{4,32}$/, "Invalid account number").nullable()
  ),
  ifscCode: z.preprocess(
    (v) => (v === "" || v == null ? null : String(v).trim().toUpperCase()),
    // Or the masked value (Level 4) sent back unchanged by the edit form; the data layer
    // drops it and keeps the stored IFSC.
    z.string().regex(/^(?:[A-Z]{4}0[A-Z0-9]{6}|X{4,}[A-Z0-9]{0,4})$/, "Invalid IFSC code").nullable()
  ),
  openingBalance: money,
  isAgencyAccount: z.boolean().optional(),
  color: z.preprocess(
    (v) => (v === "" || v == null ? "#4F46E5" : String(v).trim()),
    z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Invalid color hex code")
  ),
  notes: optionalText(500, "Notes"),
});

export const PersonalAccountUpdateSchema = PersonalAccountSchema.omit({ accountType: true }).extend({
  isActive: z.boolean().optional(),
});
