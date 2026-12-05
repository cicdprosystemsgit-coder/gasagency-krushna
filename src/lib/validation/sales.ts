/**
 * Shared schemas for commercial sales & credit ledger forms.
 * Used by: CommercialSalesClient / CreditLedgerClient (UX) and the server actions (enforcement).
 */
import { z } from "zod";
import { businessDate, id, money, optionalId, optionalText, positiveMoney, positiveQty, round2 } from "./common";

export const CommercialSaleSchema = z.object({
  customerId: id,
  productId: id,
  deliveredById: optionalId,
  qty: positiveQty,
  rate: positiveMoney,
  cashCollected: money.default(0),
  udhariPrev: money.default(0),
  date: businessDate,
});
export type CommercialSaleInput = z.input<typeof CommercialSaleSchema>;

/**
 * Derived totals — the server ALWAYS recomputes these and ignores the
 * client-sent amount / udhariNew / balance.
 * Mirrors CommercialSalesClient: amount = qty × rate,
 * udhariNew = amount − cashCollected, balance = udhariPrev + udhariNew.
 */
export function computeCommercialSaleTotals(i: { qty: number; rate: number; cashCollected: number; udhariPrev: number }) {
  const amount = round2(i.qty * i.rate);
  const udhariNew = round2(amount - i.cashCollected);
  const balance = round2(i.udhariPrev + udhariNew);
  return { amount, udhariNew, balance };
}

export const CREDIT_ENTRY_TYPES = ["CREDIT", "PAYMENT"] as const;

export const CreditEntrySchema = z.object({
  customerId: id,
  type: z.enum(CREDIT_ENTRY_TYPES, { message: "Select a valid entry type" }),
  amount: positiveMoney,
  description: optionalText(500, "Description"),
  date: businessDate,
});
export type CreditEntryInput = z.input<typeof CreditEntrySchema>;
