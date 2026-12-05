/**
 * Shared schemas for delivery vehicles and vehicle trip logs.
 */
import { z } from "zod";
import { MAX_AMOUNT, MAX_QTY, optionalId, optionalText, round2, text } from "./common";

export const VEHICLE_STATUSES = ["ACTIVE", "INACTIVE", "MAINTENANCE"] as const;
export const TRIP_STATUSES = ["LOADED", "OUT_FOR_DELIVERY", "RETURNED", "PARTIAL_RETURN"] as const;

const blankToUndef = (v: unknown) => (v === "" || v === null ? undefined : v);

export const vehicleNo = z.string().trim().toUpperCase()
  .min(1, "Vehicle number is required").max(20, "Vehicle number is too long")
  .regex(/^[A-Z0-9 -]+$/, "Vehicle number contains invalid characters");

export const VehicleSchema = z.object({
  vehicleNo,
  vehicleName: text(80, "Vehicle name"),
  vehicleType: z.preprocess(
    (v) => (v === "" || v == null ? "Two-Wheeler" : v),
    text(40, "Vehicle type").pipe(z.string().min(1))
  ),
  assignedToId: optionalId,
  notes: optionalText(500, "Notes"),
  status: z.preprocess((v) => (v === "" || v == null ? "ACTIVE" : v), z.enum(VEHICLE_STATUSES)),
});

/** Whole-number count ≥ 0; blank / missing = 0. */
const count = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? 0 : v),
  z.coerce.number({ message: "Enter a valid quantity" }).int("Quantity must be a whole number")
    .min(0, "Quantity cannot be negative").max(MAX_QTY, "Quantity is too large")
);

/** One product row of a trip (loaded at departure, returned filled / empty). */
export const TripItemSchema = z.object({
  id: z.string().max(64).optional(),
  productId: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, "Invalid product"),
  productName: z.string().max(120).optional(),
  loaded: count,
  unsoldReturned: count,
  emptyReturned: count,
  isNewReturnItem: z.boolean().optional(),
});
export type TripItem = z.infer<typeof TripItemSchema>;

/** Rows without a product (blank picker rows) are dropped before validation. */
export const TripItemsSchema = z.preprocess(
  (v) => (Array.isArray(v) ? v.filter((r) => r && typeof r === "object" && (r as { productId?: unknown }).productId) : v),
  z.array(TripItemSchema).max(50, "Too many items")
);

/** Optional datetime ("" / missing → undefined). */
export const optionalDateTime = z.preprocess(blankToUndef, z.coerce.date({ message: "Enter a valid date/time" }).optional());

export const tripStatus = z.enum(TRIP_STATUSES);

export const FuelSchema = z.object({
  fuelLitres: z.preprocess(blankToUndef, z.coerce.number({ message: "Enter valid fuel litres" })
    .min(0, "Fuel litres cannot be negative").max(10_000, "Fuel litres is too large").optional()),
  fuelAmount: z.preprocess(blankToUndef, z.coerce.number({ message: "Enter a valid fuel amount" })
    .min(0, "Fuel amount cannot be negative").max(MAX_AMOUNT, "Fuel amount is too large").transform(round2).optional()),
  fuelType: optionalText(20, "Fuel type"),
});

/** Sum the trip's per-product counts (server-computed totals). */
export function tripTotals(items: TripItem[]) {
  return items.reduce(
    (acc, it) => ({
      loaded: acc.loaded + it.loaded,
      returned: acc.returned + it.unsoldReturned,
      delivered: acc.delivered + it.emptyReturned,
    }),
    { loaded: 0, returned: 0, delivered: 0 }
  );
}
