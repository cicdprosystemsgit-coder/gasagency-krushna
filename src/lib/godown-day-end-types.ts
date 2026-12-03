export type GodownDayEndLocationType = "GODOWN" | "VEHICLE" | "OTHER";

export type GodownDayEndStatus =
  | "PENDING"
  | "MANAGER_VERIFIED"
  | "APPROVED"
  | "CORRECTION_NEEDED";

export interface GodownDayEndEntryItem {
  id: string;
  locationType: GodownDayEndLocationType;
  vehicleId?: string | null;
  locationLabel: string;
  productId: string;
  productName: string;
  filledQty: number;
  emptyQty: number;
  damagedQty: number;
  notes?: string;
}

export interface GodownDayEndSystemSnapshotItem {
  productId: string;
  productName: string;
  godownFilled: number;
  godownEmpty: number;
  vehicleFilled: number;
  vehicleEmpty: number;
  officeStock: number;
  /** Live expected physical stock across Godown + Delivery Vehicles */
  availableFilled: number;
  /** Live expected physical empties across Godown + Delivery Vehicles */
  availableEmpty: number;
  /** Agency cumulative totals from live accounting */
  totalFilled: number;
  totalEmpty: number;
}

export interface GodownDayEndVehicleOption {
  id: string;
  vehicleNo: string;
  vehicleName: string;
  vehicleType: string;
  status: string;
  driverName: string | null;
  liveFilledOnVehicle: number;
  liveEmptyOnVehicle: number;
  hasOpenTrip: boolean;
  openTripStatus: string | null;
  perProductOnVehicle: Array<{
    productId: string;
    productName: string;
    filledOnVehicle: number;
    emptyOnVehicle: number;
  }>;
}

export interface GodownDayEndChecklist {
  valvesChecked: boolean;
  countVerified: boolean;
  shuttersLocked: boolean;
  openTripsCount?: number;
  unverifiedClosingsCount?: number;
  pendingSupplyApprovalsCount?: number;
}

export interface GodownDayEndReportDTO {
  id: string;
  date: string;
  dateKey: string;
  entries: GodownDayEndEntryItem[];
  systemSnapshot: GodownDayEndSystemSnapshotItem[];
  totalDeclaredFilled: number;
  totalDeclaredEmpty: number;
  totalDeclaredDamaged: number;
  godownFilledTotal: number;
  godownEmptyTotal: number;
  vehicleFilledTotal: number;
  vehicleEmptyTotal: number;
  otherFilledTotal: number;
  otherEmptyTotal: number;
  systemFilledTotal: number;
  systemEmptyTotal: number;
  filledVariance: number;
  emptyVariance: number;
  checklist: GodownDayEndChecklist;
  keeperNotes: string | null;
  proofPhotoUrl: string | null;
  status: GodownDayEndStatus;
  submittedBy: { id: string; name: string; role: string };
  submittedAt: string;
  managerVerifiedBy: { id: string; name: string } | null;
  managerNote: string | null;
  managerVerifiedAt: string | null;
  adminConfirmedBy: { id: string; name: string } | null;
  adminNote: string | null;
  adminConfirmedAt: string | null;
}

export interface GodownDayEndContextData {
  dateKey: string;
  cylinderProducts: Array<{
    id: string;
    name: string;
  }>;
  vehicles: GodownDayEndVehicleOption[];
  systemSnapshot: GodownDayEndSystemSnapshotItem[];
  readiness: {
    openTripsCount: number;
    unverifiedClosingsCount: number;
    pendingSupplyApprovalsCount: number;
    openTripVehicles: string[];
  };
  existingReport: GodownDayEndReportDTO | null;
  recentReports: GodownDayEndReportDTO[];
}

export function computeLocationSubtotals(entries: GodownDayEndEntryItem[]) {
  let totalDeclaredFilled = 0;
  let totalDeclaredEmpty = 0;
  let totalDeclaredDamaged = 0;
  let godownFilledTotal = 0;
  let godownEmptyTotal = 0;
  let vehicleFilledTotal = 0;
  let vehicleEmptyTotal = 0;
  let otherFilledTotal = 0;
  let otherEmptyTotal = 0;

  for (const e of entries) {
    const f = Math.max(0, Math.round(Number(e.filledQty) || 0));
    const em = Math.max(0, Math.round(Number(e.emptyQty) || 0));
    const dmg = Math.max(0, Math.round(Number(e.damagedQty) || 0));

    totalDeclaredFilled += f;
    totalDeclaredEmpty += em;
    totalDeclaredDamaged += dmg;

    if (e.locationType === "GODOWN") {
      godownFilledTotal += f;
      godownEmptyTotal += em;
    } else if (e.locationType === "VEHICLE") {
      vehicleFilledTotal += f;
      vehicleEmptyTotal += em;
    } else {
      otherFilledTotal += f;
      otherEmptyTotal += em;
    }
  }

  return {
    totalDeclaredFilled,
    totalDeclaredEmpty,
    totalDeclaredDamaged,
    godownFilledTotal,
    godownEmptyTotal,
    vehicleFilledTotal,
    vehicleEmptyTotal,
    otherFilledTotal,
    otherEmptyTotal,
  };
}

export interface ProductVarianceRow {
  productId: string;
  productName: string;
  godownDeclaredFilled: number;
  godownDeclaredEmpty: number;
  vehicleDeclaredFilled: number;
  vehicleDeclaredEmpty: number;
  otherDeclaredFilled: number;
  otherDeclaredEmpty: number;
  declaredFilled: number;
  declaredEmpty: number;
  declaredDamaged: number;
  systemAvailableFilled: number;
  systemAvailableEmpty: number;
  filledVariance: number;
  emptyVariance: number;
}

export function computeProductVariances(
  entries: GodownDayEndEntryItem[],
  systemSnapshot: GodownDayEndSystemSnapshotItem[]
): ProductVarianceRow[] {
  const map = new Map<string, ProductVarianceRow>();

  for (const sys of systemSnapshot) {
    map.set(sys.productId, {
      productId: sys.productId,
      productName: sys.productName,
      godownDeclaredFilled: 0,
      godownDeclaredEmpty: 0,
      vehicleDeclaredFilled: 0,
      vehicleDeclaredEmpty: 0,
      otherDeclaredFilled: 0,
      otherDeclaredEmpty: 0,
      declaredFilled: 0,
      declaredEmpty: 0,
      declaredDamaged: 0,
      systemAvailableFilled: sys.availableFilled,
      systemAvailableEmpty: sys.availableEmpty,
      filledVariance: -sys.availableFilled,
      emptyVariance: -sys.availableEmpty,
    });
  }

  for (const e of entries) {
    if (!e.productId) continue;
    let row = map.get(e.productId);
    if (!row) {
      row = {
        productId: e.productId,
        productName: e.productName || "Cylinder",
        godownDeclaredFilled: 0,
        godownDeclaredEmpty: 0,
        vehicleDeclaredFilled: 0,
        vehicleDeclaredEmpty: 0,
        otherDeclaredFilled: 0,
        otherDeclaredEmpty: 0,
        declaredFilled: 0,
        declaredEmpty: 0,
        declaredDamaged: 0,
        systemAvailableFilled: 0,
        systemAvailableEmpty: 0,
        filledVariance: 0,
        emptyVariance: 0,
      };
      map.set(e.productId, row);
    }

    const f = Math.max(0, Math.round(Number(e.filledQty) || 0));
    const em = Math.max(0, Math.round(Number(e.emptyQty) || 0));
    const dmg = Math.max(0, Math.round(Number(e.damagedQty) || 0));

    row.declaredFilled += f;
    row.declaredEmpty += em;
    row.declaredDamaged += dmg;

    if (e.locationType === "GODOWN") {
      row.godownDeclaredFilled += f;
      row.godownDeclaredEmpty += em;
    } else if (e.locationType === "VEHICLE") {
      row.vehicleDeclaredFilled += f;
      row.vehicleDeclaredEmpty += em;
    } else {
      row.otherDeclaredFilled += f;
      row.otherDeclaredEmpty += em;
    }

    row.filledVariance = row.declaredFilled - row.systemAvailableFilled;
    row.emptyVariance = row.declaredEmpty - row.systemAvailableEmpty;
  }

  return Array.from(map.values());
}

