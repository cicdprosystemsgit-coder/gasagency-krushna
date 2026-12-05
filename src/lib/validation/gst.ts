/**
 * Shared schema + tax computation for GST invoices.
 * computeGstLine / computeGstTotals mirror GstInvoicingClient exactly; the server
 * recomputes every amount and ignores client-sent amount / tax / total values.
 */
import { z } from "zod";
import { businessDate, id, MAX_QTY, positiveMoney } from "./common";

/** GST % accepted on a line (covers all Indian slabs incl. cess-free 40%). */
export const MAX_GST_RATE = 40;

const to2 = (n: number) => Number(n.toFixed(2));

export const GstLineSchema = z.object({
  productId: id,
  hsnCode: z.preprocess(
    (v) => (v == null ? "" : v),
    z.string().trim().max(12, "HSN code is too long").regex(/^[0-9A-Za-z]*$/, "Invalid HSN code")
  ),
  gstRate: z.coerce.number().finite().min(0, "GST % cannot be negative").max(MAX_GST_RATE, `GST % cannot exceed ${MAX_GST_RATE}`),
  qty: z.coerce.number().int("Quantity must be a whole number").min(1, "Quantity must be at least 1").max(MAX_QTY),
  rate: positiveMoney,
});

export const GstInvoiceSchema = z.object({
  customerId: id,
  date: businessDate,
  items: z.array(GstLineSchema).min(1, "At least one item required").max(100, "Too many items"),
});

/** Same formula as the client's computeLineTaxes. */
export function computeGstLine(qty: number, rate: number, gstRate: number) {
  const amount = to2(qty * rate);
  const cgstAmount = to2((amount * (gstRate / 2)) / 100);
  const sgstAmount = to2((amount * (gstRate / 2)) / 100);
  const totalAmount = to2(amount + cgstAmount + sgstAmount);
  return { amount, cgstAmount, sgstAmount, totalAmount };
}

export function computeGstTotals(lines: { amount: number; cgstAmount: number; sgstAmount: number }[]) {
  const subtotal = to2(lines.reduce((a, l) => a + l.amount, 0));
  const totalCgst = to2(lines.reduce((a, l) => a + l.cgstAmount, 0));
  const totalSgst = to2(lines.reduce((a, l) => a + l.sgstAmount, 0));
  const gstAmount = to2(totalCgst + totalSgst);
  return { subtotal, gstAmount, total: to2(subtotal + gstAmount) };
}
