/**
 * Direct UPI payment URI & validation helpers (NPCI UPI Linking Specification).
 *
 * Uses encodeURIComponent (spaces as %20 rather than +) because several Indian
 * UPI apps display '+' literally in payee names and transaction notes.
 */

export const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9]{2,64}$/;
export const UTR_REGEX = /^[A-Za-z0-9]{6,35}$/;

export function normalizeUpiId(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidUpiId(raw: string): boolean {
  return UPI_ID_REGEX.test(raw.trim());
}

export function normalizeUtrNo(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

export function isValidUtrNo(raw: string): boolean {
  return UTR_REGEX.test(normalizeUtrNo(raw));
}

export interface UpiUriParams {
  upiId: string;
  merchantName: string;
  amount: number;
  txnRef?: string | null;
  note?: string | null;
}

/**
 * Builds a standard `upi://pay?...` deep-link string for QR generation and
 * mobile UPI app intent links.
 */
export function buildUpiPaymentUri({
  upiId,
  merchantName,
  amount,
  txnRef,
  note,
}: UpiUriParams): string {
  const cleanPa = normalizeUpiId(upiId);
  const cleanPn = (merchantName || "Gas Agency").replace(/\s+/g, " ").trim().slice(0, 50);
  const pairs: Array<[string, string]> = [
    ["pa", cleanPa],
    ["pn", cleanPn],
  ];

  if (Number.isFinite(amount) && amount > 0) {
    pairs.push(["am", amount.toFixed(2)]);
  }
  pairs.push(["cu", "INR"]);

  if (txnRef && txnRef.trim()) {
    pairs.push(["tr", txnRef.trim().slice(0, 35)]);
  }
  if (note && note.trim()) {
    const cleanNote = note
      .replace(/[^\w\s.\-#/]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 50);
    if (cleanNote) {
      pairs.push(["tn", cleanNote]);
    }
  }

  const query = pairs
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&");

  return `upi://pay?${query}`;
}

/**
 * Generates a compact, URL-safe transaction reference (<= 24 chars) for UPI `tr`.
 */
export function generateUpiTxnRef(prefix = "GAS"): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}${stamp}${rand}`.slice(0, 24);
}

/**
 * Resolves the online/UPI portion of a delivery payment so the server can
 * verify that a linked UpiPaymentRequest matches the actual delivery amount.
 */
export function resolveDeliveryOnlineAmount(params: {
  paymentMode: string;
  partialCollectionMode: string | null;
  effectiveCash: number;
  effectiveCredit: number;
  customerType: "DOMESTIC" | "COMMERCIAL";
}): number {
  const mode = (params.paymentMode || "CASH").trim();
  const partialMode = (params.partialCollectionMode || "CASH").trim().toUpperCase();

  if (mode === "CASH" || mode === "CREDIT" || mode === "Paybook") {
    return 0;
  }
  if (mode === "PARTIAL") {
    if (params.customerType === "DOMESTIC") {
      return Math.max(0, Number(params.effectiveCredit) || 0);
    }
    return partialMode !== "CASH" ? Math.max(0, Number(params.effectiveCash) || 0) : 0;
  }
  return Math.max(0, Number(params.effectiveCash) || 0);
}

