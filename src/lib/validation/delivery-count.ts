/**
 * Shared schemas for daily delivery-count (vehicle load) requests.
 */
import { z } from "zod";
import { id, MAX_QTY, optionalText, text } from "./common";
import { FuelSchema } from "./vehicles";

export const DELIVERY_REVIEW_ACTIONS = ["APPROVED", "REJECTED"] as const;

const count = z.coerce.number({ message: "Enter a valid quantity" })
  .int("Quantity must be a whole number").min(0, "Quantity cannot be negative").max(MAX_QTY, "Quantity is too large");

const requestDate = z.preprocess(
  (v) => (v === "" || v == null ? new Date() : v),
  z.coerce.date({ message: "Enter a valid date" }).refine(
    (d) => Math.abs(d.getTime() - Date.now()) <= 31 * 86_400_000,
    "Date must be within a month of today"
  )
);

export const DeliveryCountRequestSchema = z.object({
  date: requestDate,
  items: z.array(z.object({
    productId: id,
    productName: z.string().max(120).optional(),
    requestedQty: count,
  })).min(1, "Please specify at least one product quantity").max(50, "Too many items"),
  notes: optionalText(500, "Notes"),
});

export const FulfillDeliveryCountSchema = z.object({
  fulfilledItems: z.array(z.object({
    productId: id,
    productName: z.string().max(120).optional(),
    loadedQty: count,
  })).max(50, "Too many items"),
  fuelLitres: FuelSchema.shape.fuelLitres,
  fuelAmount: FuelSchema.shape.fuelAmount,
  fuelType: FuelSchema.shape.fuelType,
  godownNotes: optionalText(500, "Notes"),
});

export const DeliveryReviewSchema = z
  .object({
    action: z.enum(DELIVERY_REVIEW_ACTIONS),
    reviewNote: z.preprocess((v) => (v == null ? "" : v), text(500, "Note")),
  });

export const DeliveryIdsSchema = z.array(id).min(1, "Select at least one request").max(200, "Too many requests");
