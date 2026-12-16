import type { prisma } from "@/lib/prisma";

export interface DashboardAgencyMeta {
  name: string;
  oilCompany: string | null;
  distributorCode: string | null;
  city: string | null;
  state: string | null;
  timezone: string;
  themeColor: string;
  enabledFeatures: string[];
}

export function toTzDateKey(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const y = parts.find((p) => p.type === "year")?.value ?? "1970";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

export function isValidDateKey(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return false;
  const [y, m, d] = value.trim().split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Converts a YYYY-MM-DD date key in the given IANA timezone to inclusive UTC start/end Date bounds.
 */
export function getTzDayRange(
  dateKey: string,
  timeZone: string = "Asia/Kolkata"
): { start: Date; end: Date } {
  const [y, m, d] = dateKey.split("-").map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const tzParts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(probe);
  const get = (t: string) =>
    parseInt(tzParts.find((p) => p.type === t)?.value ?? "0", 10);
  const hour = get("hour") === 24 ? 0 : get("hour");
  const tzAsUtcMs = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    hour,
    get("minute"),
    get("second")
  );
  const offsetMs = tzAsUtcMs - probe.getTime();
  return {
    start: new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0) - offsetMs),
    end: new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) - offsetMs),
  };
}

export function formatTrendLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });
}

export function formatTzDateDisplay(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

export function formatTzTimeDisplay(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(date);
}

export function calcDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 100);
}

export async function getDashboardAgencyMeta(
  db: Pick<typeof prisma, "agency">,
  agencyId: string
): Promise<DashboardAgencyMeta> {
  const agency = await db.agency.findUnique({
    where: { id: agencyId },
    select: {
      name: true,
      oilCompany: true,
      distributorCode: true,
      city: true,
      state: true,
      timezone: true,
      themeColor: true,
      enabledFeatures: true,
    },
  });

  return {
    name: agency?.name || "GasAgency",
    oilCompany: agency?.oilCompany ?? null,
    distributorCode: agency?.distributorCode ?? null,
    city: agency?.city ?? null,
    state: agency?.state ?? null,
    timezone: agency?.timezone || "Asia/Kolkata",
    themeColor: agency?.themeColor || "#2563EB",
    enabledFeatures: Array.isArray(agency?.enabledFeatures) ? agency.enabledFeatures : [],
  };
}

