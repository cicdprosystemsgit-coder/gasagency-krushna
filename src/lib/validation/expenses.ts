/**
 * Shared schemas for agency expenses and employee expense claims.
 */
import { z } from "zod";
import { businessDate, money, optionalId, optionalText, positiveMoney, text } from "./common";

/** Receipts are uploaded through /api/upload-receipt → Cloudinary or Google Drive HTTPS URLs only. */
const receiptUrl = z.preprocess(
  (v) => (v === "" || v == null ? null : v),
  z
    .string()
    .max(500)
    .refine((u) => {
      try {
        const url = new URL(u);
        if (url.protocol !== "https:") return false;
        return (
          url.hostname === "res.cloudinary.com" ||
          url.hostname.endsWith(".cloudinary.com") ||
          url.hostname === "drive.google.com" ||
          url.hostname === "docs.google.com"
        );
      } catch {
        return false;
      }
    }, "Invalid receipt link")
    .nullable()
);

export const ExpenseSchema = z.object({
  description: text(500, "Description").pipe(z.string().min(1, "Description required")),
  amount: positiveMoney,
  category: z.preprocess((v) => v || "GENERAL", text(80, "Category")),
});

export const EmployeeExpenseSchema = z.object({
  expenseDate: businessDate,
  categoryId: optionalId,
  categoryLabel: text(80, "Category").pipe(z.string().min(1, "Category is required")),
  amount: positiveMoney,
  receiptUrl,
  receiptPublicId: optionalText(200, "Receipt id"),
  note: optionalText(500, "Note"),
});

export const ReviewActionSchema = z.enum(["APPROVE", "REJECT"], { message: "Invalid review action" });
export const reviewNoteText = optionalText(500, "Note");

const hexColor = z.preprocess(
  (v) => (v === "" || v == null ? null : v),
  z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/, "Invalid color hex code").nullable()
);

export const ExpenseCategorySchema = z.object({
  name: text(80, "Category name").pipe(z.string().min(1, "Category name is required")),
  monthlyBudget: z.preprocess((v) => (v === "" || v == null ? 0 : v), money),
  color: hexColor.optional(),
});

export const ExpenseCategoryUpdateSchema = z.object({
  name: text(80, "Category name").pipe(z.string().min(1, "Category name is required")).optional(),
  monthlyBudget: money.optional(),
  color: hexColor.optional(),
});
