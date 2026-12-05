/**
 * Shared schemas for salary drawings, advances, bonuses, profiles and salary requests.
 */
import { z } from "zod";
import { id, money, optionalText, positiveMoney } from "./common";

export const DRAWING_TYPES = ["SALARY", "DRAWING"] as const;
export const SALARY_REQUEST_TYPES = ["SALARY", "DRAWING", "ADVANCE", "BONUS", "ADVANCE_RECOVERY"] as const;
/** Types an employee may request for themselves. */
export const SELF_REQUEST_TYPES = ["ADVANCE", "BONUS"] as const;

const month = z.coerce.number().int().min(1, "Invalid month").max(12, "Invalid month");
const year = z.coerce.number().int().min(2000, "Invalid year").max(2100, "Invalid year");
const blankToUndef = (v: unknown) => (v === "" || v == null ? undefined : v);

/** A date within ±5 years (salary dates may be set ahead, e.g. effective-from). */
const salaryDate = z.coerce
  .date({ message: "Enter a valid date" })
  .refine((d) => Math.abs(d.getTime() - Date.now()) <= 5 * 365 * 24 * 60 * 60 * 1000, "Date is out of range");

export const SalaryProfileSchema = z.object({
  employeeId: id,
  monthlySalary: positiveMoney,
  effectiveFrom: salaryDate,
  notes: optionalText(500, "Notes"),
});

export const SalaryDrawingSchema = z.object({
  employeeId: id,
  type: z.preprocess((v) => v || "SALARY", z.enum(DRAWING_TYPES, { message: "Invalid payment type" })),
  amount: positiveMoney,
  month,
  year,
  advanceRecoveryAmount: z.preprocess(blankToUndef, money.default(0)),
  remarks: optionalText(500, "Remarks"),
});

export const AdvanceSchema = z.object({
  employeeId: id,
  amount: positiveMoney,
  advanceDate: salaryDate,
  reason: optionalText(300, "Reason"),
  notes: optionalText(500, "Notes"),
});

export const RecoverAdvanceSchema = z.object({
  advanceId: id,
  recoveryAmount: positiveMoney,
});

export const BonusSchema = z.object({
  employeeId: id,
  amount: positiveMoney,
  bonusDate: salaryDate,
  month,
  year,
  reason: optionalText(300, "Reason"),
  remarks: optionalText(500, "Remarks"),
});

/**
 * Salary request: the stored `requestData` is rebuilt from these validated
 * fields only (it is replayed on approval, so it must never hold raw input).
 */
export const SalaryRequestSchema = z.object({
  type: z.enum(SALARY_REQUEST_TYPES, { message: "Invalid request type" }),
  employeeId: id,
  amount: positiveMoney,
  month: z.preprocess(blankToUndef, month.optional()),
  year: z.preprocess(blankToUndef, year.optional()),
  remarks: optionalText(500, "Remarks"),
  reason: optionalText(300, "Reason"),
  notes: optionalText(500, "Notes"),
  advanceDate: z.preprocess(blankToUndef, salaryDate.optional()),
  bonusDate: z.preprocess(blankToUndef, salaryDate.optional()),
  advanceId: z.preprocess(blankToUndef, id.optional()),
  advanceRecoveryAmount: z.preprocess(blankToUndef, money.optional()),
});

export const reviewNote = z.preprocess(
  (v) => (v == null ? "" : v),
  z.string().trim().max(500, "Note must be at most 500 characters")
);
