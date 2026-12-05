import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { format, differenceInDays } from "date-fns";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatDate(date: Date | string): string {
  return format(new Date(date), "dd/MM/yyyy");
}

export function formatDateTime(date: Date | string): string {
  return format(new Date(date), "dd/MM/yyyy HH:mm");
}

export function getDaysUntilRenewal(nextRenewalDate: Date | string): number {
  return differenceInDays(new Date(nextRenewalDate), new Date());
}

export function getRenewalStatus(daysLeft: number): "expired" | "urgent" | "warning" | "ok" {
  if (daysLeft < 0) return "expired";
  if (daysLeft <= 7) return "urgent";
  if (daysLeft <= 30) return "warning";
  return "ok";
}

export function generateInvoiceNo(): string {
  const now = new Date();
  // invoiceNo is unique across ALL agencies: 4 random digits collided often (~40 % chance of
  // a clash on a day with 100 invoices platform-wide), so use 8 CSPRNG hex chars.
  const rand = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return `INV-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${rand}`;
}

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Admin",
  MANAGER: "Manager",
  GODOWN_KEEPER: "Godown Keeper",
  STAFF: "Staff",
  DELIVERY_BOY: "Delivery Boy",
};

export const STATUS_COLORS: Record<string, string> = {
  PENDING: "bg-yellow-100 text-yellow-800",
  APPROVED: "bg-green-100 text-green-800",
  REJECTED: "bg-red-100 text-red-800",
  CORRECTION_NEEDED: "bg-orange-100 text-orange-800",
};

/**
 * Calculates start and end of the current local day in the agency's timezone as UTC Date objects.
 */
export function getAgencyTodayRange(timezone: string = "Asia/Kolkata") {
  // Get current time formatted in agency's timezone
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  });
  
  const parts = formatter.formatToParts(new Date());
  const year = parseInt(parts.find(p => p.type === "year")!.value, 10);
  const month = parseInt(parts.find(p => p.type === "month")!.value, 10) - 1;
  const day = parseInt(parts.find(p => p.type === "day")!.value, 10);
  
  // Create dates in local timezone
  // We can construct tzDate which represents local time in that timezone
  const tzDate = new Date(new Date().toLocaleString("en-US", { timeZone: timezone }));
  const diff = tzDate.getTime() - new Date().getTime();
  
  const todayStart = new Date(tzDate.getFullYear(), tzDate.getMonth(), tzDate.getDate(), 0, 0, 0, 0);
  const todayEnd = new Date(tzDate.getFullYear(), tzDate.getMonth(), tzDate.getDate(), 23, 59, 59, 999);
  
  return {
    todayStart: new Date(todayStart.getTime() - diff),
    todayEnd: new Date(todayEnd.getTime() - diff),
  };
}

/**
 * Natural language comparison for product names:
 * Sorts numbers first (0 to 9 in ascending order: 5 < 14.2 < 19 < 47),
 * followed by alphabetical names (A to Z).
 */
export function naturalSortCompare(nameA: string, nameB: string): number {
  return nameA.localeCompare(nameB, undefined, {
    numeric: true,
    sensitivity: "base",
  });
}


