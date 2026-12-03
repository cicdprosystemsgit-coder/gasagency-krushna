import type { OnlinePaymentBreakdownItem } from "@/lib/daily-closing-types";

export type CashierClosingStatus =
  | "PENDING"
  | "CASHIER_VERIFIED"
  | "CASHIER_EDITED"
  | "CORRECTION_NEEDED";

export type CashierReportStatus =
  | "SUBMITTED"
  | "MANAGER_ACKNOWLEDGED"
  | "ADMIN_APPROVED"
  | "CORRECTION_NEEDED";

export interface CashierDenominationEntry {
  id: string;
  denomination: number;
  count: number;
  total: number;
  type: "NOTE" | "COIN" | "CUSTOM";
  label?: string;
  currencySymbol?: string;
}

export interface CashierEmployeeCheckRecord {
  employeeClosingId: string;
  employeeId: string;
  employeeName: string;
  isOfficeSale: boolean;
  verified: boolean;
  edited: boolean;
  actualCashGiven: number;
  cashCollected: number;
  onlineAmount: number;
  udhariAmount: number;
  pendingAmount: number;
  expectedTotal: number;
  shortageAmount: number;
  excessAmount: number;
  onlineBreakdown: OnlinePaymentBreakdownItem[];
  cashDenominations: CashierDenominationEntry[];
  note?: string | null;
}

export interface CashierManagerSnapshot {
  capturedAt: string;
  cashOnHand: number;
  totalCashCollected: number;
  totalOnlinePayment: number;
  totalUdhari: number;
  pendingAmount: number;
  totalCollection: number;
  grandExpected: number;
  shortageAmount: number;
  excessAmount: number;
  onlineBreakdown: OnlinePaymentBreakdownItem[];
  employees: Array<{
    employeeClosingId: string;
    deliveryBoyId: string;
    employeeName: string;
    isOfficeSale: boolean;
    actualCashGiven: number;
    cashCollected: number;
    onlineAmount: number;
    udhariAmount: number;
    pendingAmount: number;
    expectedTotal: number;
    shortageAmount: number;
    excessAmount: number;
    onlineBreakdown: OnlinePaymentBreakdownItem[];
    cashDenominations: CashierDenominationEntry[];
  }>;
}

export interface CashierEmployeeRowDTO {
  id: string;
  dailyClosingId: string;
  deliveryBoyId: string;
  deliveryBoy: { id: string; name: string };
  isOfficeSale: boolean;
  totalDelivered: number;
  pendingQty: number;
  returnedQty: number;
  cashCollected: number;
  actualCashGiven: number;
  cashDenominations: CashierDenominationEntry[];
  onlineAmount: number;
  onlineBreakdown: OnlinePaymentBreakdownItem[];
  udhariAmount: number;
  pendingAmount: number;
  expectedTotal: number;
  shortageAmount: number;
  excessAmount: number;
  notes: string | null;
  submissionStatus: string;
  cashierVerified: boolean;
  cashierEdited: boolean;
  cashierVerifiedAt: string | null;
  cashierNotes: string | null;
}

export interface CashierOfficeCounterSummary {
  totalCash: number;
  totalOnline: number;
  totalCredit: number;
  totalAmount: number;
  transactionCount: number;
  receiptCount: number;
  receiptCash: number;
  receiptOnline: number;
  onlineBreakdown: OnlinePaymentBreakdownItem[];
  includedInDailyClosing: boolean;
}

export interface CashierVerificationReportDTO {
  id: string;
  dailyClosingId: string;
  date: string;
  dateKey: string;
  verifiedCashOnHand: number;
  verifiedExpectedCash: number;
  verifiedOnlineTotal: number;
  verifiedUdhariTotal: number;
  verifiedPendingTotal: number;
  officeCashTotal: number;
  officeOnlineTotal: number;
  officeCreditTotal: number;
  grandVerifiedTotal: number;
  shortageAmount: number;
  excessAmount: number;
  cashDenominations: CashierDenominationEntry[];
  onlineBreakdown: OnlinePaymentBreakdownItem[];
  paymentMethodChecks: Record<string, boolean>;
  employeeChecks: CashierEmployeeCheckRecord[];
  officeChecks: Record<string, boolean>;
  managerSnapshot: CashierManagerSnapshot | null;
  hadEdits: boolean;
  editReason: string | null;
  status: CashierReportStatus;
  submittedById: string;
  submittedBy: { id: string; name: string };
  submittedAt: string;
  cashierNotes: string | null;
  managerReviewedBy: { id: string; name: string } | null;
  managerReviewedAt: string | null;
  managerNote: string | null;
  adminApprovedBy: { id: string; name: string } | null;
  adminApprovedAt: string | null;
  adminNote: string | null;
}

export interface CashierDailyClosingDTO {
  id: string;
  date: string;
  dateKey: string;
  status: string;
  cashVerified: boolean;
  managerApprovedAt: string | null;
  adminApprovedAt: string | null;
  cashierStatus: CashierClosingStatus;
  cashierVerifiedAt: string | null;
  cashierVerifiedBy: { id: string; name: string } | null;
  cashierNotes: string | null;
  totalDeliveries: number;
  totalCashCollected: number;
  cashOnHand: number;
  totalOnlinePayment: number;
  onlineBreakdown: OnlinePaymentBreakdownItem[];
  cashDenominations: CashierDenominationEntry[];
  totalUdhari: number;
  totalCollection: number;
  pendingAmount: number;
  grandExpected: number;
  shortageAmount: number;
  excessAmount: number;
  notes: string | null;
  employeeClosings: CashierEmployeeRowDTO[];
  cashierReport: CashierVerificationReportDTO | null;
}

export interface CashierQueueItemSummary {
  id: string;
  date: string;
  dateKey: string;
  status: string;
  managerApprovedAt: string | null;
  adminApprovedAt: string | null;
  cashierStatus: CashierClosingStatus;
  cashOnHand: number;
  totalOnlinePayment: number;
  totalUdhari: number;
  pendingAmount: number;
  totalCollection: number;
  employeeCount: number;
  hadEdits: boolean;
  reportStatus: CashierReportStatus | null;
  grandVerifiedTotal: number;
}

