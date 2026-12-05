/**
 * Attendance, shift and regularization schemas (Phase 2 of docs/SECURITY_HARDENING_PLAN.md).
 * Shared by the attendance server actions and their forms.
 */
import { z } from "zod";
import { id, optionalText, text } from "./common";

export const ATTENDANCE_STATUSES = ["PRESENT", "ABSENT", "HALF_DAY", "ON_LEAVE", "HOLIDAY"] as const;
export const attendanceStatus = z.enum(ATTENDANCE_STATUSES, { message: "Invalid attendance status" });

/** "YYYY-MM-DD" (or any parseable date) within ±1 year of today. */
const DAY_MS = 24 * 60 * 60 * 1000;
export const attendanceDate = z.coerce
  .date({ message: "Enter a valid date" })
  .refine((d) => Math.abs(d.getTime() - Date.now()) <= 366 * DAY_MS, "Date is out of range");

/** Optional GPS coordinate (punch in/out). */
export const latitude = z.number().finite().min(-90).max(90).optional();
export const longitude = z.number().finite().min(-180).max(180).optional();
export const punchCoordsSchema = z.object({ lat: latitude, lng: longitude });

export const monthYearSchema = z.object({
  month: z.coerce.number().int().min(1, "Invalid month").max(12, "Invalid month"),
  year: z.coerce.number().int().min(2000, "Invalid year").max(2100, "Invalid year"),
});

export const markAttendanceSchema = z.object({
  employeeId: id,
  date: attendanceDate,
  status: attendanceStatus,
  notes: optionalText(500, "Notes").optional(),
});

export const bulkMarkAttendanceSchema = z.object({
  employeeIds: z.array(id).min(1, "Select at least one employee").max(500, "Too many employees at once"),
  date: attendanceDate,
  status: attendanceStatus,
});

const optionalDateTime = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? undefined : v),
  z.coerce.date({ message: "Enter a valid time" }).optional(),
);

export const regularizationRequestSchema = z
  .object({
    date: attendanceDate.refine((d) => d.getTime() <= Date.now() + DAY_MS, "Date cannot be in the future"),
    reason: text(1000, "Reason").pipe(z.string().min(3, "Please give a reason")),
    requestedPunchIn: optionalDateTime,
    requestedPunchOut: optionalDateTime,
  })
  .refine(
    (v) => !v.requestedPunchIn || !v.requestedPunchOut || v.requestedPunchOut > v.requestedPunchIn,
    { message: "Punch-out must be after punch-in", path: ["requestedPunchOut"] },
  );

export const reviewRegularizationSchema = z.object({
  id,
  status: z.enum(["APPROVED", "REJECTED"], { message: "Invalid decision" }),
  reviewNote: optionalText(500, "Review note").optional(),
});

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm time format");
export const shiftSchema = z.object({
  name: text(60, "Shift name").pipe(z.string().min(1, "Shift name is required")),
  startTime: hhmm,
  endTime: hhmm,
  gracePeriod: z.coerce.number().int().min(0, "Grace period cannot be negative").max(240, "Grace period is too long").optional(),
  isDefault: z.boolean().optional(),
});

export const dateRangeSchema = z
  .object({ start: attendanceDate, end: attendanceDate })
  .refine((v) => v.end >= v.start, { message: "End date must be after start date", path: ["end"] })
  .refine((v) => v.end.getTime() - v.start.getTime() <= 370 * DAY_MS, { message: "Range is too long", path: ["end"] });
