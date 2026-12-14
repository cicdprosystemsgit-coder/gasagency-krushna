import { z } from "zod";
import { optionalText, text } from "./common";

export const PRIORITY_TASK_LEVELS = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export const PRIORITY_TASK_STATUSES = ["PENDING", "COMPLETED"] as const;
export const PRIORITY_TASK_CATEGORIES = [
  "FINANCE",
  "PAYMENT",
  "COMPLIANCE",
  "OPERATIONS",
  "FOLLOW_UP",
  "GENERAL",
] as const;

const optionalDueDate = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z
    .union([
      z.null(),
      z.coerce
        .date({ message: "Enter a valid due date" })
        .refine(
          (d) => Math.abs(d.getTime() - Date.now()) <= 10 * 365 * 24 * 60 * 60 * 1000,
          "Due date is out of range"
        ),
    ])
);

export const PriorityTaskCreateSchema = z.object({
  title: text(180, "Task title").pipe(z.string().min(1, "Task title is required")),
  description: optionalText(1000, "Description"),
  category: z
    .enum(PRIORITY_TASK_CATEGORIES, { message: "Invalid task category" })
    .default("FINANCE"),
  priority: z
    .enum(PRIORITY_TASK_LEVELS, { message: "Invalid priority level" })
    .default("MEDIUM"),
  dueDate: optionalDueDate,
});

export const PriorityTaskUpdateSchema = z.object({
  title: text(180, "Task title").pipe(z.string().min(1, "Task title is required")),
  description: optionalText(1000, "Description"),
  category: z.enum(PRIORITY_TASK_CATEGORIES, { message: "Invalid task category" }),
  priority: z.enum(PRIORITY_TASK_LEVELS, { message: "Invalid priority level" }),
  status: z.enum(PRIORITY_TASK_STATUSES, { message: "Invalid task status" }).optional(),
  dueDate: optionalDueDate,
});

