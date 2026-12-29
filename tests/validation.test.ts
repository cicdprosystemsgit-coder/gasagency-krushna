/**
 * Table-driven tests for the shared validation schemas and server-side
 * recomputation (Phase 2 of docs/SECURITY_HARDENING_PLAN.md).
 *
 * Run: npm run test:validation
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { CommercialSaleSchema, computeCommercialSaleTotals, CreditEntrySchema } from "../src/lib/validation/sales";
import { OfficeTransactionSchema, officeTransactionAmount, PaymentReceiptSchema, CompanyPaymentSchema } from "../src/lib/validation/transactions";
import { GstInvoiceSchema, computeGstLine, computeGstTotals } from "../src/lib/validation/gst";
import { SalaryDrawingSchema, SalaryRequestSchema, AdvanceSchema } from "../src/lib/validation/salaries";
import { EmployeeExpenseSchema, ExpenseCategorySchema, ExpenseSchema, ReviewActionSchema } from "../src/lib/validation/expenses";
import { AddTransactionSchema, PersonalAccountSchema, TransferSchema } from "../src/lib/validation/accounts";
import { CylinderItemsSchema, GodownEntrySchema } from "../src/lib/validation/godown";
import { DeliveryFormSchema } from "../src/lib/validation/deliveries";
import { ProductSchema, SortOrderSchema, StartingStockSchema } from "../src/lib/validation/products";
import { TripItemsSchema, VehicleSchema, tripTotals } from "../src/lib/validation/vehicles";
import { CustomerSchema, customerRuleError } from "../src/lib/validation/customers";
import { LeaveApplicationSchema, LeaveReviewSchema, computeLeaveDays } from "../src/lib/validation/leave";
import { DeliveryCountRequestSchema, FulfillDeliveryCountSchema } from "../src/lib/validation/delivery-count";
import { nonNegativeFieldError, payloadBoundsError } from "../src/lib/validation/common";

const ID = "ckabc123def456";
const today = new Date().toISOString().slice(0, 10);
const future = new Date(Date.now() + 10 * 24 * 3600 * 1000).toISOString();

type Case = [name: string, input: unknown, ok: boolean];

function run(schemaName: string, schema: { safeParse(v: unknown): { success: boolean } }, cases: Case[]) {
  for (const [name, input, ok] of cases) {
    test(`${schemaName}: ${name}`, () => {
      assert.equal(schema.safeParse(input).success, ok);
    });
  }
}

// ── Commercial sales / credit ledger ────────────────────────────────────────
const sale = { customerId: ID, productId: ID, qty: "2", rate: "850", cashCollected: "1000", udhariPrev: "0", date: today };
run("CommercialSale", CommercialSaleSchema, [
  ["valid", sale, true],
  ["negative qty", { ...sale, qty: "-1" }, false],
  ["fractional qty", { ...sale, qty: "1.5" }, false],
  ["zero rate", { ...sale, rate: "0" }, false],
  ["NaN rate", { ...sale, rate: "abc" }, false],
  ["negative cash", { ...sale, cashCollected: "-5" }, false],
  ["huge amount", { ...sale, rate: "99999999999" }, false],
  ["future date", { ...sale, date: future }, false],
  ["bad id", { ...sale, customerId: "x'; drop table" }, false],
]);
test("computeCommercialSaleTotals recomputes amount / udhari", () => {
  assert.deepEqual(computeCommercialSaleTotals({ qty: 2, rate: 850, cashCollected: 1000, udhariPrev: 300 }), {
    amount: 1700, udhariNew: 700, balance: 1000,
  });
});
run("CreditEntry", CreditEntrySchema, [
  ["valid", { customerId: ID, type: "PAYMENT", amount: "500", date: today }, true],
  ["bad type", { customerId: ID, type: "REFUND", amount: "500", date: today }, false],
  ["zero amount", { customerId: ID, type: "CREDIT", amount: "0", date: today }, false],
]);

// ── Office transactions / receipts / company payments ───────────────────────
const txn = { type: "OTHER", qty: "2", unitRate: "100", paymentMode: "CASH", date: new Date().toISOString() };
run("OfficeTransaction", OfficeTransactionSchema, [
  ["valid", txn, true],
  ["blank qty defaults to 1", { ...txn, qty: "" }, true],
  ["negative qty", { ...txn, qty: "-3" }, false],
  ["bad type", { ...txn, type: "FREE_MONEY" }, false],
  ["regulator without customer", { ...txn, type: "REGULATOR", regulatorNo: "R1" }, false],
  ["regulator ok", { ...txn, type: "REGULATOR", regulatorNo: "R-1/22", customerId: ID }, true],
  ["replace same serial", { ...txn, type: "REGULATOR_REPLACE", customerId: ID, oldRegulatorNo: "A1", newRegulatorNo: "A1" }, false],
  ["credit without customer", { ...txn, paymentMode: "CREDIT" }, false],
  ["named payment app", { ...txn, paymentMode: "PhonePe" }, true],
]);
test("office transaction amount = qty × rate (rounded)", () => {
  assert.equal(officeTransactionAmount(3, 33.335), 100.01);
});
run("PaymentReceipt", PaymentReceiptSchema, [
  ["valid", { customerId: ID, amount: 500, paymentMode: "CASH", date: today }, true],
  ["NaN amount", { customerId: ID, amount: Number.NaN, paymentMode: "CASH", date: today }, false],
  ["missing customer", { customerId: "", amount: 5, paymentMode: "CASH", date: today }, false],
]);
run("CompanyPayment", CompanyPaymentSchema, [
  ["valid", { date: today, amount: "25000", productId: "NONE", qtyCylinders: "" }, true],
  ["negative cylinders", { date: today, amount: "25000", qtyCylinders: "-4" }, false],
  ["infinite amount", { date: today, amount: "Infinity" }, false],
]);

// ── GST ─────────────────────────────────────────────────────────────────────
const line = { productId: ID, hsnCode: "2711", gstRate: 5, qty: 2, rate: 1000 };
run("GstInvoice", GstInvoiceSchema, [
  ["valid", { customerId: ID, date: today, items: [line] }, true],
  ["no items", { customerId: ID, date: today, items: [] }, false],
  ["gst 99%", { customerId: ID, date: today, items: [{ ...line, gstRate: 99 }] }, false],
  ["negative qty", { customerId: ID, date: today, items: [{ ...line, qty: -1 }] }, false],
  ["bad hsn", { customerId: ID, date: today, items: [{ ...line, hsnCode: "<script>" }] }, false],
]);
test("GST computation matches the client formula", () => {
  const l = computeGstLine(2, 1000, 5);
  assert.deepEqual(l, { amount: 2000, cgstAmount: 50, sgstAmount: 50, totalAmount: 2100 });
  assert.deepEqual(computeGstTotals([l, l]), { subtotal: 4000, gstAmount: 200, total: 4200 });
});

// ── Salaries ────────────────────────────────────────────────────────────────
run("SalaryDrawing", SalaryDrawingSchema, [
  ["valid", { employeeId: ID, type: "SALARY", amount: "15000", month: "11", year: "2026", advanceRecoveryAmount: "0" }, true],
  ["month 13", { employeeId: ID, type: "SALARY", amount: "15000", month: "13", year: "2026" }, false],
  ["type BONUS not allowed here", { employeeId: ID, type: "BONUS", amount: "1", month: "1", year: "2026" }, false],
  ["negative recovery", { employeeId: ID, amount: "1", month: "1", year: "2026", advanceRecoveryAmount: "-5" }, false],
]);
run("SalaryRequest", SalaryRequestSchema, [
  ["advance", { type: "ADVANCE", employeeId: ID, amount: "2000", advanceDate: today, reason: "medical" }, true],
  ["unknown type", { type: "LOAN", employeeId: ID, amount: "2000" }, false],
  ["zero amount", { type: "BONUS", employeeId: ID, amount: "0" }, false],
]);
run("Advance", AdvanceSchema, [
  ["valid", { employeeId: ID, amount: "1000", advanceDate: today }, true],
  ["invalid date", { employeeId: ID, amount: "1000", advanceDate: "not-a-date" }, false],
]);

// ── Expenses ────────────────────────────────────────────────────────────────
run("Expense", ExpenseSchema, [
  ["valid", { description: "Diesel", amount: "500" }, true],
  ["blank description", { description: "   ", amount: "500" }, false],
]);
const claim = { expenseDate: today, categoryLabel: "Fuel", amount: 250 };
run("EmployeeExpense", EmployeeExpenseSchema, [
  ["valid", claim, true],
  ["cloudinary receipt", { ...claim, receiptUrl: "https://res.cloudinary.com/x/image/upload/a.jpg" }, true],
  ["google drive receipt", { ...claim, receiptUrl: "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQr/view" }, true],
  ["javascript: receipt", { ...claim, receiptUrl: "javascript:alert(1)" }, false],
  ["foreign host receipt", { ...claim, receiptUrl: "https://evil.example/a.jpg" }, false],
  ["negative amount", { ...claim, amount: -1 }, false],
]);
run("ReviewAction", ReviewActionSchema, [
  ["approve", "APPROVE", true],
  ["other", "DELETE", false],
]);
run("ExpenseCategory", ExpenseCategorySchema, [
  ["valid", { name: "Fuel", monthlyBudget: 15000, color: "#10B981" }, true],
  ["negative budget", { name: "Fuel", monthlyBudget: -100 }, false],
  ["bad color", { name: "Fuel", color: "red" }, false],
]);

// ── Accounts ────────────────────────────────────────────────────────────────
const acctTxn = { accountId: ID, date: today, type: "EXPENSE", amount: 100, description: "Tea" };
run("AddTransaction", AddTransactionSchema, [
  ["valid", acctTxn, true],
  ["single-entry transfer rejected", { ...acctTxn, type: "TRANSFER_IN" }, false],
  ["NaN amount", { ...acctTxn, amount: Number.NaN }, false],
]);
run("Transfer", TransferSchema, [
  ["valid", { fromAccountId: ID, toAccountId: "ckother999", amount: 10, date: today }, true],
  ["negative", { fromAccountId: ID, toAccountId: "ckother999", amount: -10, date: today }, false],
]);
run("PersonalAccount", PersonalAccountSchema, [
  ["valid", { name: "Main Bank", accountType: "BANK", openingBalance: 5000, ifscCode: "SBIN0001234", accountNo: "1234567890", color: "#4F46E5" }, true],
  ["negative opening", { name: "Main Bank", accountType: "BANK", openingBalance: -1 }, false],
  ["bad ifsc", { name: "Main Bank", accountType: "BANK", openingBalance: 0, ifscCode: "BAD" }, false],
]);

// ── Godown / deliveries ─────────────────────────────────────────────────────
run("CylinderItems", CylinderItemsSchema, [
  ["valid", [{ productId: ID, qty: 40 }], true],
  ["negative", [{ productId: ID, qty: -40 }], false],
  ["fractional", [{ productId: ID, qty: 1.5 }], false],
]);
run("GodownEntry", GodownEntrySchema, [
  ["valid", { vehicleNo: "mh 12 ab 1234", entryDate: today }, true],
  ["bad vehicle", { vehicleNo: "<b>x</b>", entryDate: today }, false],
]);
const delivery = { deliveredQty: "1", cashCollected: "850", paymentMode: "CASH", date: today };
run("DeliveryForm", DeliveryFormSchema, [
  ["valid", delivery, true],
  ["negative credit", { ...delivery, paymentMode: "CREDIT", creditAmount: "-500" }, false],
  ["negative cash", { ...delivery, cashCollected: "-1" }, false],
  ["foreign proof url", { ...delivery, paymentReceiptUrl: "https://evil.example/x.jpg" }, false],
  ["future date", { ...delivery, date: future }, false],
]);

// ── Products ───────────────────────────────────────────────────────────────
const product = { name: "LPG 14.2kg", isCylinder: "true", hsnCode: "27111900", gstRate: "5", unitCost: "800", saleRate: "905" };
run("Product", ProductSchema, [
  ["valid", product, true],
  ["blank name", { ...product, name: "  " }, false],
  ["negative cost", { ...product, unitCost: "-1" }, false],
  ["GST too high", { ...product, gstRate: "99" }, false],
  ["HSN with symbols", { ...product, hsnCode: "27<11>" }, false],
  ["blank GST defaults", { ...product, gstRate: "" }, true],
]);
test("Product: margin computed when blank/0", () => {
  const p = ProductSchema.parse({ ...product, margin: "" });
  assert.equal(p.margin, 105);
  assert.equal(p.gstRate, 5);
});
test("Product: negative margin allowed when explicit", () => {
  assert.equal(ProductSchema.parse({ ...product, margin: "-20" }).margin, -20);
});
run("StartingStock", StartingStockSchema, [
  ["valid", { items: [{ productId: ID, filledQty: "10", emptyQty: "" }], date: today }, true],
  ["negative", { items: [{ productId: ID, filledQty: -5 }], date: today }, false],
  ["fractional", { items: [{ productId: ID, filledQty: 1.5 }], date: today }, false],
  ["empty", { items: [], date: today }, false],
]);
run("SortOrder", SortOrderSchema, [
  ["valid", [ID, "ckother000001"], true],
  ["duplicates", [ID, ID], false],
]);

// ── Vehicles / trips ───────────────────────────────────────────────────────
run("Vehicle", VehicleSchema, [
  ["valid", { vehicleNo: "MH12AB1234", vehicleName: "Bike 1" }, true],
  ["bad status", { vehicleNo: "MH12AB1234", vehicleName: "Bike", status: "DELETED" }, false],
  ["bad vehicleNo", { vehicleNo: "x;drop", vehicleName: "Bike" }, false],
]);
run("TripItems", TripItemsSchema, [
  ["valid", [{ productId: ID, loaded: 5 }], true],
  ["blank rows dropped", [{ productId: "", loaded: 5 }, { productId: ID, loaded: 2 }], true],
  ["negative loaded", [{ productId: ID, loaded: -1 }], false],
  ["fractional return", [{ productId: ID, loaded: 2, unsoldReturned: 0.5 }], false],
]);
test("tripTotals: sums per field", () => {
  const items = TripItemsSchema.parse([
    { productId: ID, loaded: 5, unsoldReturned: 1, emptyReturned: 3 },
    { productId: ID, loaded: 2, emptyReturned: 2 },
  ]);
  assert.deepEqual(tripTotals(items), { loaded: 7, returned: 1, delivered: 5 });
});

// ── Customers ──────────────────────────────────────────────────────────────
const customer = { name: "Ravi", phone: "9876543210", address: "Pune", customerCode: "C1" };
run("Customer", CustomerSchema, [
  ["valid", customer, true],
  ["landline ok", { ...customer, phone: "020-2567 1234" }, true],
  ["bad phone", { ...customer, phone: "call me" }, false],
  ["bad email", { ...customer, email: "nope" }, false],
  ["bad GST", { ...customer, gstNumber: "123" }, false],
  ["bad type", { ...customer, type: "VIP" }, false],
]);
test("customerRuleError: commercial needs business type", () => {
  const c = CustomerSchema.parse({ ...customer, type: "COMMERCIAL" });
  assert.match(customerRuleError("COMMERCIAL", c) ?? "", /Business Type/);
  assert.equal(customerRuleError("DOMESTIC", c), null);
});

// ── Leave ──────────────────────────────────────────────────────────────────
const leave = { leaveType: "CASUAL", startDate: today, endDate: today, reason: "Family function" };
run("LeaveApplication", LeaveApplicationSchema, [
  ["valid", leave, true],
  ["bad type", { ...leave, leaveType: "VACATION" }, false],
  ["end before start", { ...leave, endDate: "2000-01-01" }, false],
  ["blank reason", { ...leave, reason: " " }, false],
]);
test("computeLeaveDays: inclusive, half day = 0.5", () => {
  assert.equal(computeLeaveDays(new Date("2026-12-01"), new Date("2026-12-03"), "CASUAL"), 3);
  assert.equal(computeLeaveDays(new Date("2026-12-01"), new Date("2026-12-01"), "HALF_DAY"), 0.5);
});
run("LeaveReview", LeaveReviewSchema, [
  ["approve", { action: "APPROVED" }, true],
  ["reject w/o note", { action: "REJECTED", note: "" }, false],
  ["bad action", { action: "DELETE" }, false],
]);

// ── Delivery-count requests ────────────────────────────────────────────────
run("DeliveryCountRequest", DeliveryCountRequestSchema, [
  ["valid", { date: today, items: [{ productId: ID, requestedQty: 10 }] }, true],
  ["negative", { date: today, items: [{ productId: ID, requestedQty: -1 }] }, false],
  ["no items", { date: today, items: [] }, false],
]);
run("FulfillDeliveryCount", FulfillDeliveryCountSchema, [
  ["valid", { fulfilledItems: [{ productId: ID, loadedQty: 4 }], fuelAmount: 500 }, true],
  ["negative fuel", { fulfilledItems: [], fuelAmount: -1 }, false],
]);

// ── Payload bounds helpers ─────────────────────────────────────────────────
test("payloadBoundsError: rejects NaN/Infinity, huge, deep, long", () => {
  assert.equal(payloadBoundsError({ a: 1, b: [{ c: "x" }] }), null);
  assert.match(payloadBoundsError({ a: Number.NaN }) ?? "", /valid number/);
  assert.match(payloadBoundsError({ a: 1e12 }) ?? "", /too large/);
  assert.match(payloadBoundsError({ s: "x".repeat(6000) }) ?? "", /too long/);
  let deep: unknown = 1;
  for (let i = 0; i < 10; i++) deep = { d: deep };
  assert.match(payloadBoundsError(deep) ?? "", /nested/);
});
test("nonNegativeFieldError: flags negatives, ignores blanks", () => {
  assert.equal(nonNegativeFieldError({ a: "", b: null, c: 5 }, ["a", "b", "c"]), null);
  assert.match(nonNegativeFieldError({ a: -1 }, ["a"]) ?? "", /negative/);
  assert.match(nonNegativeFieldError({ a: "abc" }, ["a"]) ?? "", /valid number/);
});

// ── Attendance / system-admin schemas (gap-closure round) ────────────────────
import {
  markAttendanceSchema,
  bulkMarkAttendanceSchema,
  regularizationRequestSchema,
  reviewRegularizationSchema,
  shiftSchema,
  punchCoordsSchema,
  dateRangeSchema,
} from "../src/lib/validation/attendance";
import { createAgencySchema, addAgencyUserSchema } from "../src/lib/validation/system-admin";

const attendanceCases: [string, { safeParse(v: unknown): { success: boolean } }, unknown, boolean][] = [
  ["mark ok", markAttendanceSchema, { employeeId: ID, date: today, status: "PRESENT" }, true],
  ["mark bad status", markAttendanceSchema, { employeeId: ID, date: today, status: "PAID_HOLIDAY_FOREVER" }, false],
  ["mark bad date", markAttendanceSchema, { employeeId: ID, date: "not-a-date", status: "ABSENT" }, false],
  ["mark id injection", markAttendanceSchema, { employeeId: "x' OR 1=1", date: today, status: "ABSENT" }, false],
  ["bulk empty", bulkMarkAttendanceSchema, { employeeIds: [], date: today, status: "PRESENT" }, false],
  ["bulk too many", bulkMarkAttendanceSchema, { employeeIds: Array(501).fill(ID), date: today, status: "PRESENT" }, false],
  ["regularize ok", regularizationRequestSchema, { date: today, reason: "Forgot to punch in", requestedPunchIn: `${today}T09:00:00`, requestedPunchOut: `${today}T18:00:00` }, true],
  ["regularize out before in", regularizationRequestSchema, { date: today, reason: "Forgot", requestedPunchIn: `${today}T18:00:00`, requestedPunchOut: `${today}T09:00:00` }, false],
  ["regularize future", regularizationRequestSchema, { date: future, reason: "Future day" }, false],
  ["regularize huge reason", regularizationRequestSchema, { date: today, reason: "x".repeat(1001) }, false],
  ["review bad decision", reviewRegularizationSchema, { id: ID, status: "MAYBE" }, false],
  ["shift ok", shiftSchema, { name: "Morning", startTime: "09:00", endTime: "18:00", gracePeriod: 15 }, true],
  ["shift bad time", shiftSchema, { name: "Morning", startTime: "25:00", endTime: "18:00" }, false],
  ["coords ok", punchCoordsSchema, { lat: 19.07, lng: 72.87 }, true],
  ["coords out of range", punchCoordsSchema, { lat: 200, lng: 72.87 }, false],
  ["coords NaN", punchCoordsSchema, { lat: NaN, lng: 1 }, false],
  ["range reversed", dateRangeSchema, { start: today, end: "2020-01-01" }, false],
];
for (const [name, schema, input, ok] of attendanceCases) {
  test(`attendance: ${name}`, () => assert.equal(schema.safeParse(input).success, ok));
}

const agency = {
  name: "Shree Gas", ownerName: "Owner", email: "Owner@Example.com", phone: "9876543210",
  address: "Main road", city: "Pune", state: "MH", slug: "shree-gas",
  adminName: "Admin", adminEmail: "admin@example.com", adminPassword: "Str0ng!Passw0rd",
};
test("system-admin: createAgency ok + lowercases email", () => {
  const r = createAgencySchema.safeParse(agency);
  assert.ok(r.success);
  assert.equal(r.success && r.data.email, "owner@example.com");
});
test("system-admin: createAgency rejects bad slug", () =>
  assert.equal(createAgencySchema.safeParse({ ...agency, slug: "../admin" }).success, false));
test("system-admin: addAgencyUser rejects SYSTEM_ADMIN role", () =>
  assert.equal(addAgencyUserSchema.safeParse({ name: "X", email: "x@example.com", role: "SYSTEM_ADMIN", password: "p" }).success, false));

// ── Customer portal tokens (Phase 6 V39) ─────────────────────────────────────
import { isValidPortalToken } from "../src/lib/validation/portal";

test("portalToken: rejects short customer codes and malformed values", () => {
  for (const bad of ["", "129480", "CUST01", "C-123456", "../etc/passwd", "a".repeat(23), "a".repeat(65), null, undefined]) {
    assert.equal(isValidPortalToken(bad), false, `should reject ${String(bad)}`);
  }
});

test("portalToken: accepts only 32-char lowercase hex tokens (M8)", () => {
  assert.equal(isValidPortalToken("0123456789abcdef0123456789abcdef"), true);
  assert.equal(isValidPortalToken(" 0123456789abcdef0123456789abcdef "), true, "trimmed");
  // cuid-format tokens were partly time/counter-based and are rotated by migration
  for (const bad of [
    "cm4abc1234567890123456789",
    "0123456789ABCDEF0123456789ABCDEF",
    "0123456789abcdef0123456789abcde",
    "0123456789abcdef0123456789abcdef0",
    "0123456789abcdef0123456789abcdeg",
  ]) {
    assert.equal(isValidPortalToken(bad), false, `should reject ${bad}`);
  }
});

// ── Direct UPI QR settings & payment verification ───────────────────────────
import {
  AgencyUpiSettingsSchema,
  ConfirmUpiPaymentRequestSchema,
  CreateUpiPaymentRequestSchema,
} from "../src/lib/validation/upi";
import { buildUpiPaymentUri, isValidUpiId } from "../src/lib/upi";

run("AgencyUpiSettings", AgencyUpiSettingsSchema, [
  ["valid merchant UPI", { upiId: "Agency.Gas@YBL", upiMerchantName: "Sharma Gas", upiQrEnabled: true }, true],
  ["disabled without UPI", { upiId: "", upiMerchantName: "", upiQrEnabled: false }, true],
  ["invalid UPI missing @", { upiId: "agencyokaxis", upiMerchantName: "Test", upiQrEnabled: true }, false],
  ["invalid UPI spaces", { upiId: "agency @okaxis", upiMerchantName: "Test", upiQrEnabled: true }, false],
]);

run("CreateUpiPaymentRequest", CreateUpiPaymentRequestSchema, [
  ["valid amount", { amount: 850, customerId: ID, paymentApp: "PhonePe", note: "Refill" }, true],
  ["zero amount", { amount: 0, paymentApp: "UPI" }, false],
  ["negative amount", { amount: -100, paymentApp: "UPI" }, false],
  ["bad customerId", { amount: 850, customerId: "../etc", paymentApp: "UPI" }, false],
]);

run("ConfirmUpiPaymentRequest", ConfirmUpiPaymentRequestSchema, [
  ["valid with 12-digit UTR", { requestId: ID, utrNo: "4321 9876 5432", paymentApp: "GPay" }, true],
  ["valid without UTR", { requestId: ID, utrNo: "", paymentApp: "PhonePe" }, true],
  ["too short UTR", { requestId: ID, utrNo: "123", paymentApp: "UPI" }, false],
  ["bad UTR chars", { requestId: ID, utrNo: "4321-9876!", paymentApp: "UPI" }, false],
]);

test("UPI URI builder formats amount, merchant name, and %20 spaces", () => {
  assert.equal(isValidUpiId("sharma.gas@okaxis"), true);
  const uri = buildUpiPaymentUri({
    upiId: "Sharma.Gas@OKAXIS",
    merchantName: "Sharma Gas Agency",
    amount: 850,
    txnRef: "GAS123",
    note: "Cylinder #1",
  });
  assert.equal(
    uri,
    "upi://pay?pa=sharma.gas%40okaxis&pn=Sharma%20Gas%20Agency&am=850.00&cu=INR&tr=GAS123&tn=Cylinder%20%231"
  );
});

test("DeliveryForm accepts valid UTR and rejects malformed UTR", () => {
  const ok = DeliveryFormSchema.safeParse({
    deliveredQty: "1",
    cashCollected: "850",
    paymentMode: "PhonePe",
    date: today,
    utrNo: "432198765432",
  });
  assert.equal(ok.success, true);

  const bad = DeliveryFormSchema.safeParse({
    deliveredQty: "1",
    cashCollected: "850",
    paymentMode: "PhonePe",
    date: today,
    utrNo: "12",
  });
  assert.equal(bad.success, false);
});

// ── Multi-UPI Accounts & Delivery Boy Assignment ─────────────────────────────
import {
  AgencyUpiAccountSchema,
  AssignDeliveryBoyUpiSchema,
  UpiGlobalPolicySchema,
} from "../src/lib/validation/upi";
import { selectDeliveryBoyUpiAccounts } from "../src/lib/upi-accounts";

run("AgencyUpiAccount", AgencyUpiAccountSchema, [
  ["valid merchant account", { label: "Ramesh Paytm", upiId: "Ramesh.Gas@PAYTM", merchantName: "Sharma Gas", provider: "Paytm Business", isDefault: true, isActive: true }, true],
  ["short label rejected", { label: "A", upiId: "a@ybl", merchantName: "Sharma Gas" }, false],
  ["bad upiId rejected", { label: "Ramesh", upiId: "not-a-upi", merchantName: "Sharma Gas" }, false],
]);

run("AssignDeliveryBoyUpi", AssignDeliveryBoyUpiSchema, [
  ["valid single primary", { userId: ID, upiAccountIds: [ID], primaryUpiAccountId: ID }, true],
  ["valid empty clear", { userId: ID, upiAccountIds: [], primaryUpiAccountId: null }, true],
  ["primary outside assigned list rejected", { userId: ID, upiAccountIds: [ID], primaryUpiAccountId: "other123" }, false],
]);

run("UpiGlobalPolicy", UpiGlobalPolicySchema, [
  ["valid policy", { upiQrEnabled: true, upiFallbackToDefault: false }, true],
]);

test("selectDeliveryBoyUpiAccounts resolves primary assigned, fallback ON/OFF, and disabled", () => {
  const acc1 = { id: "u1", label: "Ramesh QR", upiId: "ramesh@paytm", merchantName: "Gas", provider: "Paytm Business", isDefault: false, isActive: true };
  const acc2 = { id: "u2", label: "Commercial QR", upiId: "comm@ybl", merchantName: "Gas", provider: "PhonePe Business", isDefault: true, isActive: true };
  const accInactive = { id: "u3", label: "Old QR", upiId: "old@ybl", merchantName: "Gas", provider: "UPI", isDefault: false, isActive: false };

  // Multiple assigned -> primary sorted first
  const multi = selectDeliveryBoyUpiAccounts({
    upiQrEnabled: true,
    upiFallbackToDefault: false,
    assignments: [
      { upiAccountId: "u2", isPrimary: false, upiAccount: acc2 },
      { upiAccountId: "u1", isPrimary: true, upiAccount: acc1 },
      { upiAccountId: "u3", isPrimary: false, upiAccount: accInactive },
    ],
    agencyAccounts: [acc1, acc2],
  });
  assert.equal(multi.accounts.length, 2);
  assert.equal(multi.primaryAccountId, "u1");
  assert.equal(multi.accounts[0].source, "ASSIGNED");

  // Unassigned with fallback ON -> uses agency default
  const fallbackOn = selectDeliveryBoyUpiAccounts({
    upiQrEnabled: true,
    upiFallbackToDefault: true,
    assignments: [],
    agencyAccounts: [acc1, acc2],
  });
  assert.equal(fallbackOn.accounts.length, 1);
  assert.equal(fallbackOn.primaryAccountId, "u2");
  assert.equal(fallbackOn.accounts[0].source, "AGENCY_DEFAULT");

  // Unassigned with fallback OFF -> empty
  const fallbackOff = selectDeliveryBoyUpiAccounts({
    upiQrEnabled: true,
    upiFallbackToDefault: false,
    assignments: [],
    agencyAccounts: [acc1, acc2],
  });
  assert.equal(fallbackOff.accounts.length, 0);
  assert.equal(fallbackOff.primaryAccountId, null);

  // Globally disabled -> empty even with assignments
  const disabled = selectDeliveryBoyUpiAccounts({
    upiQrEnabled: false,
    upiFallbackToDefault: true,
    assignments: [{ upiAccountId: "u1", isPrimary: true, upiAccount: acc1 }],
    agencyAccounts: [acc1, acc2],
  });
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.accounts.length, 0);
});

import { resolveDeliveryOnlineAmount } from "../src/lib/upi";

test("resolveDeliveryOnlineAmount computes exact online portion per mode & customer type", () => {
  assert.equal(
    resolveDeliveryOnlineAmount({ paymentMode: "CASH", partialCollectionMode: null, effectiveCash: 850, effectiveCredit: 0, customerType: "DOMESTIC" }),
    0
  );
  assert.equal(
    resolveDeliveryOnlineAmount({ paymentMode: "CREDIT", partialCollectionMode: null, effectiveCash: 0, effectiveCredit: 850, customerType: "COMMERCIAL" }),
    0
  );
  assert.equal(
    resolveDeliveryOnlineAmount({ paymentMode: "Paybook", partialCollectionMode: null, effectiveCash: 850, effectiveCredit: 0, customerType: "DOMESTIC" }),
    0
  );
  assert.equal(
    resolveDeliveryOnlineAmount({ paymentMode: "PhonePe", partialCollectionMode: null, effectiveCash: 850, effectiveCredit: 0, customerType: "DOMESTIC" }),
    850
  );
  assert.equal(
    resolveDeliveryOnlineAmount({ paymentMode: "PARTIAL", partialCollectionMode: "GPay", effectiveCash: 350, effectiveCredit: 500, customerType: "DOMESTIC" }),
    500
  );
  assert.equal(
    resolveDeliveryOnlineAmount({ paymentMode: "PARTIAL", partialCollectionMode: "Paytm", effectiveCash: 600, effectiveCredit: 1200, customerType: "COMMERCIAL" }),
    600
  );
  assert.equal(
    resolveDeliveryOnlineAmount({ paymentMode: "PARTIAL", partialCollectionMode: "CASH", effectiveCash: 600, effectiveCredit: 1200, customerType: "COMMERCIAL" }),
    0
  );
});
