/**
 * Shared schemas for leave requests. `computeLeaveDays` is the single source
 * of truth for duration: the server recomputes it, the client-sent value is
 * ignored.
 */
import { z } from "zod";
import { id, text } from "./common";

export const LEAVE_TYPES = [
  "CASUAL", "SICK", "EARNED", "HALF_DAY", "EMERGENCY", "MATERNITY", "PATERNITY", "UNPAID",
] as const;
export const LEAVE_REVIEW_ACTIONS = ["APPROVED", "REJECTED"] as const;

const DAY_MS = 86_400_000;
/** Longest single leave request accepted (maternity leave is 26 weeks). */
export const MAX_LEAVE_DAYS = 190;

/** Inclusive day count; HALF_DAY is always 0.5. Mirrors the leave form. */
export function computeLeaveDays(start: Date, end: Date, type: string): number {
  if (type === "HALF_DAY") return 0.5;
  if (end < start) return 0;
  return Math.floor((end.getTime() - start.getTime()) / DAY_MS) + 1;
}

const leaveDate = z.coerce.date({ message: "Select a valid date" });

export const LeaveApplicationSchema = z
  .object({
    leaveType: z.enum(LEAVE_TYPES, { message: "Select a valid leave type" }),
    startDate: leaveDate,
    endDate: leaveDate,
    reason: text(1000, "Reason").pipe(z.string().min(1, "Reason is required")),
  })
  .superRefine((v, ctx) => {
    if (v.endDate < v.startDate) {
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "End date cannot be before start date" });
      return;
    }
    if (v.leaveType === "HALF_DAY" && v.endDate.getTime() !== v.startDate.getTime()) {
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "A half-day leave must start and end on the same day" });
    }
    if (computeLeaveDays(v.startDate, v.endDate, v.leaveType) > MAX_LEAVE_DAYS) {
      ctx.addIssue({ code: "custom", path: ["endDate"], message: `Leave cannot exceed ${MAX_LEAVE_DAYS} days` });
    }
    const yearMs = 366 * DAY_MS;
    if (Math.abs(v.startDate.getTime() - Date.now()) > yearMs) {
      ctx.addIssue({ code: "custom", path: ["startDate"], message: "Start date must be within a year of today" });
    }
  });

export const LeaveReviewSchema = z
  .object({
    action: z.enum(LEAVE_REVIEW_ACTIONS),
    note: z.preprocess((v) => (v == null ? "" : v), text(500, "Note")),
  })
  .refine((v) => v.action !== "REJECTED" || v.note.length > 0, {
    path: ["note"],
    message: "Rejection reason is required",
  });

export const LeaveIdsSchema = z.array(id).min(1, "Select at least one request").max(200, "Too many requests");
