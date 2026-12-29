export interface ResolvedUpiAccount {
  id: string;
  label: string;
  upiId: string;
  merchantName: string;
  provider: string;
  isDefault: boolean;
  isPrimary: boolean;
  source: "ASSIGNED" | "AGENCY_DEFAULT";
}

export interface UpiAccountSelectionResult {
  enabled: boolean;
  fallbackToDefault: boolean;
  accounts: ResolvedUpiAccount[];
  primaryAccountId: string | null;
}

export interface RawUpiAccountRow {
  id: string;
  label: string;
  upiId: string;
  merchantName: string;
  provider: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface RawUpiAssignmentRow {
  upiAccountId: string;
  isPrimary: boolean;
  upiAccount: RawUpiAccountRow;
}

/**
 * Pure resolver: computes the exact list of UPI / Merchant accounts a delivery boy
 * is allowed to collect payments into, given their explicit assignments and the
 * agency's default/fallback configuration.
 */
export function selectDeliveryBoyUpiAccounts(params: {
  upiQrEnabled: boolean;
  upiFallbackToDefault: boolean;
  assignments: readonly RawUpiAssignmentRow[];
  agencyAccounts: readonly RawUpiAccountRow[];
  legacyFallback?: { upiId: string | null; upiMerchantName: string | null; agencyName: string } | null;
}): UpiAccountSelectionResult {
  if (!params.upiQrEnabled) {
    return {
      enabled: false,
      fallbackToDefault: params.upiFallbackToDefault,
      accounts: [],
      primaryAccountId: null,
    };
  }

  const activeAssigned = params.assignments
    .filter((a) => a.upiAccount && a.upiAccount.isActive)
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.upiAccount.label.localeCompare(b.upiAccount.label));

  if (activeAssigned.length > 0) {
    const accounts: ResolvedUpiAccount[] = activeAssigned.map((a, idx) => ({
      id: a.upiAccount.id,
      label: a.upiAccount.label,
      upiId: a.upiAccount.upiId,
      merchantName: a.upiAccount.merchantName,
      provider: a.upiAccount.provider,
      isDefault: a.upiAccount.isDefault,
      isPrimary: a.isPrimary || idx === 0,
      source: "ASSIGNED",
    }));
    const primary = accounts.find((a) => a.isPrimary) ?? accounts[0];
    return {
      enabled: true,
      fallbackToDefault: params.upiFallbackToDefault,
      accounts,
      primaryAccountId: primary?.id ?? null,
    };
  }

  if (params.upiFallbackToDefault) {
    const activeAgency = params.agencyAccounts.filter((a) => a.isActive);
    const defaultAcc = activeAgency.find((a) => a.isDefault) ?? activeAgency[0] ?? null;
    if (defaultAcc) {
      return {
        enabled: true,
        fallbackToDefault: true,
        accounts: [
          {
            id: defaultAcc.id,
            label: defaultAcc.label,
            upiId: defaultAcc.upiId,
            merchantName: defaultAcc.merchantName,
            provider: defaultAcc.provider,
            isDefault: defaultAcc.isDefault,
            isPrimary: true,
            source: "AGENCY_DEFAULT",
          },
        ],
        primaryAccountId: defaultAcc.id,
      };
    }

    if (params.legacyFallback?.upiId) {
      return {
        enabled: true,
        fallbackToDefault: true,
        accounts: [
          {
            id: "legacy-default",
            label: params.legacyFallback.upiMerchantName || params.legacyFallback.agencyName || "Agency UPI",
            upiId: params.legacyFallback.upiId,
            merchantName: (params.legacyFallback.upiMerchantName || params.legacyFallback.agencyName || "Gas Agency").trim(),
            provider: "UPI",
            isDefault: true,
            isPrimary: true,
            source: "AGENCY_DEFAULT",
          },
        ],
        primaryAccountId: "legacy-default",
      };
    }
  }

  return {
    enabled: true,
    fallbackToDefault: params.upiFallbackToDefault,
    accounts: [],
    primaryAccountId: null,
  };
}

