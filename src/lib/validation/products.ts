/**
 * Shared schemas for the product catalog (create / update / recover).
 */
import { z } from "zod";
import { businessDate, id, MAX_AMOUNT, MAX_QTY, money, optionalText, round2, text } from "./common";

const emptyToUndef = (v: unknown) => (v === "" || v === null ? undefined : v);

export const ProductSchema = z
  .object({
    name: text(120, "Product name").pipe(z.string().min(1, "Product name is required")),
    isCylinder: z.preprocess((v) => v === "true" || v === true, z.boolean()),
    hsnCode: z.preprocess(
      (v) => (typeof v === "string" ? v.trim().toUpperCase() : v),
      optionalText(12, "HSN code").refine(
        (s) => s === null || /^[A-Z0-9]+$/.test(s),
        "HSN code must be letters and digits only"
      )
    ),
    gstRate: z.preprocess(
      emptyToUndef,
      z.coerce.number({ message: "Enter a valid GST rate" }).min(0, "GST rate cannot be negative")
        .max(40, "GST rate is too high").default(5)
    ),
    unitCost: z.preprocess(emptyToUndef, money.default(0)),
    saleRate: z.preprocess(emptyToUndef, money.default(0)),
    // Margin may be negative (sale below cost); 0 / blank means "compute it".
    margin: z.preprocess(
      emptyToUndef,
      z.coerce.number({ message: "Enter a valid margin" })
        .min(-MAX_AMOUNT, "Margin is too large").max(MAX_AMOUNT, "Margin is too large")
        .transform(round2).optional()
    ),
    changeNote: optionalText(500, "Change note"),
  })
  .transform((p) => ({
    ...p,
    margin: p.margin !== undefined && p.margin !== 0 ? p.margin : round2(p.saleRate - p.unitCost),
  }));

export type ProductInput = z.infer<typeof ProductSchema>;

/** Opening stock rows: whole numbers ≥ 0 (blank = 0). */
const stockCount = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? 0 : v),
  z.coerce.number({ message: "Enter a valid quantity" }).int("Quantity must be a whole number")
    .min(0, "Quantity cannot be negative").max(MAX_QTY, "Quantity is too large")
);

export const StartingStockSchema = z.object({
  items: z.array(z.object({ productId: id, filledQty: stockCount, emptyQty: stockCount }))
    .min(1, "No products selected for starting stock setup").max(500, "Too many products"),
  date: businessDate,
  notes: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? "Initial starting stock setup" : v),
    text(200, "Notes")
  ),
});

/** Sort order payload: a list of unique product ids. */
export const SortOrderSchema = z.array(id).max(1000, "Too many products")
  .refine((ids) => new Set(ids).size === ids.length, "Duplicate products in order");
