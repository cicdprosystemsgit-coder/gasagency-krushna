/**
 * Shared schemas for godown (company vehicle) entry / exit records.
 */
import { z } from "zod";
import { businessDate, id, MAX_QTY, optionalText } from "./common";

export const CylinderItemSchema = z.object({
  productId: id,
  productName: z.string().max(120).optional(),
  qty: z.coerce.number().int("Quantity must be a whole number").min(0, "Quantity cannot be negative").max(MAX_QTY),
});

export const CylinderItemsSchema = z.array(CylinderItemSchema).max(50, "Too many items");

export const GodownEntrySchema = z.object({
  vehicleNo: z.string().trim().toUpperCase().min(1, "Vehicle number is required").max(20, "Vehicle number is too long")
    .regex(/^[A-Z0-9 -]+$/, "Vehicle number contains invalid characters"),
  entryDate: businessDate,
  notes: optionalText(500, "Notes"),
  ervNo: optionalText(60, "ERV number"),
  ervDate: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.date().nullable()),
});

export const GodownExitSchema = z.object({
  recordId: id,
  exitDate: businessDate,
  exitNotes: optionalText(500, "Exit notes"),
  ervNo: optionalText(60, "ERV number"),
  ervDate: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.date().nullable()),
});

/** Godown stock movement (receive / dispatch / edit). */
export const GodownMovementSchema = z.object({
  qty: z.coerce.number({ message: "Quantity must be greater than 0" })
    .int("Quantity must be a whole number").min(1, "Quantity must be greater than 0").max(MAX_QTY),
  date: businessDate,
  batchNo: optionalText(60, "Batch number"),
  invoiceNo: optionalText(80, "Invoice number"),
  invoiceDate: z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.date().nullable()),
  notes: optionalText(500, "Notes"),
});

/** GPS fields: optional finite numbers in range (null when absent/invalid). */
export function parseCoord(v: FormDataEntryValue | null, limit: number): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}
