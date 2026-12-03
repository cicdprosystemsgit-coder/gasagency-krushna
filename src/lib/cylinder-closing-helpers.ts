export type CylinderClosingStatusType =
  | "PENDING"
  | "SUBMITTED_TO_GODOWN"
  | "VERIFIED_BY_GODOWN"
  | "CONFIRMED";

export type CylinderFlowTypeValue =
  | "NORMAL"
  | "UNSOLD_FILLED_RETURN"
  | "NO_EMPTY_NC"
  | "EXTRA_EMPTY_RECOVERY"
  | "DAMAGED_LEAKAGE"
  | "SWAPPED_PRODUCT"
  | "SHORTAGE_MISSING";

export interface CylinderFlowOption {
  value: CylinderFlowTypeValue;
  label: string;
  shortLabel: string;
  badgeClass: string;
  description: string;
}

export const CYLINDER_FLOW_OPTIONS: CylinderFlowOption[] = [
  {
    value: "NORMAL",
    label: "Normal Delivery & Return",
    shortLabel: "Normal",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    description: "Standard delivered count with expected empty return",
  },
  {
    value: "UNSOLD_FILLED_RETURN",
    label: "Unsold Filled Return",
    shortLabel: "Filled Return",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    description: "Undelivered / pending order full cylinders returned to godown",
  },
  {
    value: "NO_EMPTY_NC",
    label: "No Empty (NC / New Connection)",
    shortLabel: "NC / No Empty",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
    description: "New connection or customer kept cylinder (no empty shell due)",
  },
  {
    value: "EXTRA_EMPTY_RECOVERY",
    label: "Extra Empty Collected",
    shortLabel: "Extra Empty",
    badgeClass: "bg-teal-50 text-teal-700 border-teal-200",
    description: "Previous pending empty cylinder collected from customer",
  },
  {
    value: "DAMAGED_LEAKAGE",
    label: "Damaged / Leakage Cylinder",
    shortLabel: "Damaged / Leak",
    badgeClass: "bg-orange-50 text-orange-700 border-orange-200",
    description: "Defective, seal-broken, or leaking cylinder returned",
  },
  {
    value: "SWAPPED_PRODUCT",
    label: "Swapped / Different Size Return",
    shortLabel: "Swapped Size",
    badgeClass: "bg-purple-50 text-purple-700 border-purple-200",
    description: "Different product/size returned than originally loaded",
  },
  {
    value: "SHORTAGE_MISSING",
    label: "Missing / Shortage Cylinder",
    shortLabel: "Missing / Short",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    description: "Unaccounted missing cylinder requiring review",
  },
];

export function getCylinderFlowMeta(flowType?: string | null): CylinderFlowOption {
  return (
    CYLINDER_FLOW_OPTIONS.find((opt) => opt.value === flowType) ||
    CYLINDER_FLOW_OPTIONS[0]
  );
}

export interface CylinderClosingItemDTO {
  id?: string;
  productId: string;
  productName: string;
  loadedQty: number;
  deliveredQty: number;
  pendingQty: number;
  expectedEmptyQty: number;

  // Delivery boy numbers
  filledReturnQty: number;
  emptyReturnQty: number;
  damagedQty: number;
  flowType: CylinderFlowTypeValue;
  itemNotes: string;

  // Godown keeper numbers
  verifiedFilledQty: number;
  verifiedEmptyQty: number;
  verifiedDamagedQty: number;
  isVerifiedByGodown: boolean;
  verifiedAt?: string | null;
  godownItemNotes?: string | null;

  // Admin/Manager final numbers
  finalFilledQty: number;
  finalEmptyQty: number;
  finalDamagedQty: number;
}

export interface CylinderClosingDTO {
  id: string;
  date: string;
  dateKey: string;
  deliveryBoyId: string;
  deliveryBoy: { id: string; name: string; phone?: string | null };
  vehicleId: string | null;
  vehicle: { id: string; vehicleNo: string; vehicleName: string } | null;
  tripNumber: number;
  tripLogId: string | null;
  tripLogIds: string[];

  totalLoaded: number;
  totalDelivered: number;
  totalPending: number;
  totalFilledReturned: number;
  totalEmptyReturned: number;
  totalDamaged: number;
  filledVariance: number;
  emptyVariance: number;

  status: CylinderClosingStatusType;
  deliveryBoyNotes: string | null;
  submittedAt: string | null;

  godownKeeperId: string | null;
  godownKeeper: { id: string; name: string } | null;
  godownNotes: string | null;
  godownVerifiedAt: string | null;

  confirmedById: string | null;
  confirmedBy: { id: string; name: string; role?: string } | null;
  confirmedByRole: string | null;
  adminManagerNotes: string | null;
  confirmedAt: string | null;

  lastEditedById: string | null;
  lastEditedByRole: string | null;
  lastEditedAt: string | null;
  syncedToTripLogs: boolean;

  items: CylinderClosingItemDTO[];
}

export interface AwaitingDeliveryBoyDTO {
  deliveryBoyId: string;
  deliveryBoyName: string;
  deliveryBoyPhone?: string | null;
  vehicleId: string | null;
  vehicleLabel: string | null;
  tripNumber: number;
  tripLogId: string | null;
  tripLogIds: string[];
  totalLoaded: number;
  totalDelivered: number;
  totalPending: number;
  expectedEmptyQty: number;
  items: CylinderClosingItemDTO[];
}

export interface ReturnHandoffPayload {
  closingId: string;
  dateKey: string;
  deliveryBoyId: string;
  deliveryBoyName: string;
  vehicleId: string | null;
  tripNumber: number;
  tripLogId: string | null;
  tripLogIds: string[];
  godownNotes: string | null;
  items: Array<{
    productId: string;
    productName: string;
    loadedQty: number;
    deliveredQty: number;
    pendingQty: number;
    expectedEmptyQty: number;
    verifiedFilledQty: number;
    verifiedEmptyQty: number;
    verifiedDamagedQty: number;
    flowType: CylinderFlowTypeValue;
    godownItemNotes?: string | null;
  }>;
}

export function getActiveStageValues(
  item: Pick<
    CylinderClosingItemDTO,
    | "filledReturnQty"
    | "emptyReturnQty"
    | "damagedQty"
    | "verifiedFilledQty"
    | "verifiedEmptyQty"
    | "verifiedDamagedQty"
    | "finalFilledQty"
    | "finalEmptyQty"
    | "finalDamagedQty"
  >,
  status: CylinderClosingStatusType | string
) {
  if (status === "CONFIRMED") {
    return {
      filled: Number(item.finalFilledQty) || 0,
      empty: Number(item.finalEmptyQty) || 0,
      damaged: Number(item.finalDamagedQty) || 0,
    };
  }
  if (status === "VERIFIED_BY_GODOWN") {
    return {
      filled: Number(item.verifiedFilledQty) || 0,
      empty: Number(item.verifiedEmptyQty) || 0,
      damaged: Number(item.verifiedDamagedQty) || 0,
    };
  }
  return {
    filled: Number(item.filledReturnQty) || 0,
    empty: Number(item.emptyReturnQty) || 0,
    damaged: Number(item.damagedQty) || 0,
  };
}

export function computeItemVariances(
  item: CylinderClosingItemDTO,
  status: CylinderClosingStatusType | string
) {
  const active = getActiveStageValues(item, status);
  const filledVariance = item.deliveredQty + active.filled + active.damaged - item.loadedQty;
  const emptyVariance = active.empty - item.expectedEmptyQty;
  return {
    ...active,
    filledVariance,
    emptyVariance,
  };
}

export function computeClosingAggregates(
  items: CylinderClosingItemDTO[],
  status: CylinderClosingStatusType | string
) {
  let totalLoaded = 0;
  let totalDelivered = 0;
  let totalPending = 0;
  let totalFilledReturned = 0;
  let totalEmptyReturned = 0;
  let totalDamaged = 0;
  let filledVariance = 0;
  let emptyVariance = 0;

  for (const item of items) {
    const v = computeItemVariances(item, status);
    totalLoaded += Number(item.loadedQty) || 0;
    totalDelivered += Number(item.deliveredQty) || 0;
    totalPending += Number(item.pendingQty) || 0;
    totalFilledReturned += v.filled;
    totalEmptyReturned += v.empty;
    totalDamaged += v.damaged;
    filledVariance += v.filledVariance;
    emptyVariance += v.emptyVariance;
  }

  return {
    totalLoaded,
    totalDelivered,
    totalPending,
    totalFilledReturned,
    totalEmptyReturned,
    totalDamaged,
    filledVariance,
    emptyVariance,
  };
}

