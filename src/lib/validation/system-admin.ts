/**
 * System-admin (platform) form schemas (Phase 2 of docs/SECURITY_HARDENING_PLAN.md).
 */
import { z } from "zod";
import { optionalText, text } from "./common";

const required = (max: number, label: string) =>
  text(max, label).pipe(z.string().min(1, `${label} is required`));

const email = z.string().trim().toLowerCase().max(254, "Email is too long").pipe(z.email("Enter a valid email"));
const phoneText = z
  .string()
  .trim()
  .max(20, "Phone is too long")
  .regex(/^[+\d][\d\s-]{5,19}$/, "Enter a valid phone number");
const optionalPhone = z.preprocess((v) => (v === "" || v == null ? null : v), phoneText.nullable());

export const agencySlug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/, "Slug may use a–z, 0–9 and hyphens (max 50)");

const plan = z.preprocess((v) => (v === "" || v == null ? "basic" : v), z.string().trim().max(30).regex(/^[a-z_]+$/, "Invalid plan"));

const agencyFields = {
  name: required(120, "Agency name"),
  ownerName: required(120, "Owner name"),
  phone: phoneText,
  address: required(500, "Address"),
  city: required(80, "City"),
  state: required(80, "State"),
  gstin: optionalText(15, "GSTIN"),
  distributorCode: optionalText(40, "Distributor code"),
  oilCompany: optionalText(60, "Oil company"),
  licenseNo: optionalText(60, "License number"),
  plan,
  notes: optionalText(2000, "Notes"),
};

export const createAgencySchema = z.object({
  ...agencyFields,
  email,
  slug: agencySlug,
  adminName: required(120, "Admin name"),
  adminEmail: email,
  adminPhone: optionalPhone,
  adminPassword: z.string().max(200, "Password is too long"),
});

export const updateAgencySchema = z.object({
  ...agencyFields,
  slug: z.preprocess((v) => (v === "" || v == null ? null : v), agencySlug.nullable()),
});

export const AGENCY_USER_ROLES = ["ADMIN", "MANAGER", "GODOWN_KEEPER", "CASHIER", "STAFF", "DELIVERY_BOY"] as const;
export const addAgencyUserSchema = z.object({
  name: required(120, "Name"),
  email,
  phone: optionalPhone,
  role: z.enum(AGENCY_USER_ROLES, { message: "Invalid role" }),
  password: z.string().max(200, "Password is too long"),
});
