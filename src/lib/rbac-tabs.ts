export interface TabDefinition {
  key: string;
  label: string;
  description?: string;
}

export interface PageTabConfig {
  resource: string;
  pageTitle: string;
  tabs: TabDefinition[];
}

export const TAB_ACTION_PREFIX = "tab:";

export function tabActionKey(tabKey: string): string {
  return `${TAB_ACTION_PREFIX}${tabKey}`;
}

export function isTabAction(action: string): boolean {
  return action.startsWith(TAB_ACTION_PREFIX);
}

export function parseTabKeyFromAction(action: string): string | null {
  return isTabAction(action) ? action.slice(TAB_ACTION_PREFIX.length) : null;
}

/**
 * Master Registry of every Multi-Tab Page / Resource in the Application.
 * Used by both Access & Role Management UI and runtime multi-tab page enforcement.
 */
export const PAGE_TAB_REGISTRY: PageTabConfig[] = [
  {
    resource: "approvals",
    pageTitle: "Approvals Hub",
    tabs: [
      { key: "daily", label: "Daily Summaries", description: "Delivery daily summary submissions" },
      { key: "delivery", label: "Delivery Loads", description: "Vehicle cylinder load & fuel requests" },
      { key: "godown-day-end", label: "Godown Day End", description: "Day-end godown & fleet stock declarations" },
      { key: "cashier-reports", label: "Cashier Reports", description: "Cashier verified cash & payment reconciliation reports" },
      { key: "salary", label: "Salary Requests", description: "Employee salary & advance requests" },
      { key: "leave", label: "Leave Requests", description: "Staff leave approval workflow" },
      { key: "expense", label: "Expense Requests", description: "Employee expense reimbursement claims" },
    ],
  },
  {
    resource: "godown",
    pageTitle: "Godown & Yard Management",
    tabs: [
      { key: "supply", label: "Stock Arrivals & Refills", description: "Plant truck arrivals & refilled receipts" },
      { key: "fleet", label: "Fleet Loading & Dispatch", description: "Internal fleet vehicle loading & departures" },
      { key: "requests", label: "Vehicle Loading Requests", description: "Delivery boy cylinder load requests" },
      { key: "live", label: "Live Godown Stock", description: "Current physical filled/empty cylinder balances" },
      { key: "day-end", label: "Godown Day End", description: "Informational end-of-day stock close report" },
    ],
  },
  {
    resource: "deliveryRequests",
    pageTitle: "Vehicle Loading Requests",
    tabs: [
      { key: "APPROVED", label: "Ready to Load", description: "Manager-approved requests queued for loading" },
      { key: "PENDING", label: "Pending Requests", description: "Unreviewed cylinder count requests" },
      { key: "FULFILLED", label: "Loaded History", description: "Fulfilled & dispatched vehicle load history" },
    ],
  },
  {
    resource: "dailySheet",
    pageTitle: "Daily Cylinder Reconciliation Sheet",
    tabs: [
      { key: "calculator", label: "Cylinder Tally Sheet", description: "Product-wise delivered, empty & full return tally" },
      { key: "deliveryBoys", label: "Driver Reconciliation", description: "Per-driver/vehicle cylinder & cash reconciliation" },
      { key: "customerPending", label: "Customer Pending", description: "Outstanding empty cylinder & payment dues" },
      { key: "notes", label: "Sheet Notes & Lock", description: "Closing notes and register verification" },
    ],
  },
  {
    resource: "monthlyRecords",
    pageTitle: "Monthly Master Executive Ledger",
    tabs: [
      { key: "summary", label: "Monthly P&L Summary", description: "14-point monthly cash flow & profit ledger" },
      { key: "salary", label: "Payroll & Uchal", description: "Monthly salary drawings & advances" },
      { key: "credit", label: "Credit / Udhari Aging", description: "Commercial & customer credit accounts" },
      { key: "distribution", label: "Driver Distribution", description: "Monthly cylinder distribution by driver" },
      { key: "stock", label: "Stock Audit Details", description: "Product-wise monthly stock audit" },
      { key: "fleetDigital", label: "Fleet, Digital & Bank", description: "Vehicle fuel, UPI breakdown & bank deposits" },
    ],
  },
  {
    resource: "stock",
    pageTitle: "Daily Stock Register & Tally",
    tabs: [
      { key: "summary", label: "1. Cylinder Stock Balance", description: "Opening, arrivals, dispatches & closing balance" },
      { key: "staff", label: "2. Staff Empty Balance", description: "Pending empty cylinders with staff" },
      { key: "cash", label: "3. Cash & Expenses", description: "Daily denominations & cash register expenses" },
      { key: "delivery_udhari", label: "4. Delivery Boy Udhari", description: "Driver shortage & cash handover ledger" },
      { key: "product_history", label: "5. Product Movement History", description: "Per-product stock ledger trace" },
    ],
  },
  {
    resource: "inventory",
    pageTitle: "Office Cylinder Stock",
    tabs: [
      { key: "dashboard", label: "Stock Overview", description: "Office inventory dashboard & summary KPIs" },
      { key: "cylinders", label: "Cylinders", description: "Cylinder product SKUs & pricing" },
      { key: "external", label: "Accessories & Others", description: "Stoves, pipes, regulators & accessories" },
      { key: "deleted", label: "Archived / Deleted", description: "Inactive or archived inventory items" },
    ],
  },
  {
    resource: "vehicles",
    pageTitle: "Delivery Fleet Management",
    tabs: [
      { key: "fleet", label: "Fleet Vehicles", description: "Vehicle roster, RC & insurance status" },
      { key: "trips", label: "Trip Logs", description: "Departure/return trips & odometer logs" },
      { key: "assignments", label: "Driver Assignments", description: "Default vehicle-to-driver assignments" },
    ],
  },
  {
    resource: "customers",
    pageTitle: "Customer Management",
    tabs: [
      { key: "DOMESTIC", label: "Domestic Customers", description: "Household domestic connections" },
      { key: "COMMERCIAL", label: "Commercial Customers", description: "19kg/business & hotel bulk accounts" },
      { key: "DELETED", label: "Deleted / Archived", description: "Deactivated customer records" },
    ],
  },
  {
    resource: "transactions",
    pageTitle: "Office Cash Transactions",
    tabs: [
      { key: "Inventory", label: "Inventory Sales", description: "Direct office accessory & refill sales" },
      { key: "Cylinder / Gas New Connection", label: "New Connection", description: "SV / new cylinder & regulator deposits" },
    ],
  },
  {
    resource: "commercialSales",
    pageTitle: "Commercial Sales",
    tabs: [
      { key: "sales", label: "Sales Ledger", description: "Commercial invoices & sale entries" },
      { key: "cylinders", label: "Cylinder Tracking", description: "Pending empty commercial cylinders" },
    ],
  },
  {
    resource: "accounts",
    pageTitle: "Agency Bank & Account Statement",
    tabs: [
      { key: "statement", label: "Account Statement", description: "Agency bank & cash transaction ledger" },
      { key: "drawings", label: "Partner Drawings", description: "Owner/partner capital withdrawals & transfers" },
    ],
  },
  {
    resource: "salaries",
    pageTitle: "Salaries & Drawings",
    tabs: [
      { key: "Payroll Overview", label: "Payroll Overview", description: "Current month payroll summary & payout" },
      { key: "Salary History", label: "Salary History", description: "Historical salary drawings & payslips" },
      { key: "Advances / Udhari", label: "Advances / Udhari", description: "Employee cash advances & recoveries" },
      { key: "Bonuses", label: "Bonuses", description: "Performance & festival bonuses" },
      { key: "Salary Profiles", label: "Salary Profiles", description: "Base salary & commission setup" },
      { key: "Approvals", label: "Approvals / My Requests", description: "Salary advance & withdrawal requests" },
    ],
  },
  {
    resource: "mySalary",
    pageTitle: "My Salary & Payslips",
    tabs: [
      { key: "Overview", label: "Overview", description: "Personal net pay & YTD summary" },
      { key: "Payslips", label: "Payslips", description: "Printable monthly salary slips" },
      { key: "Advances", label: "Advances", description: "Active Udhari & advance deductions" },
      { key: "Bonuses", label: "Bonuses", description: "Bonus payouts received" },
      { key: "My Requests", label: "My Requests", description: "Requested advances & status" },
    ],
  },
  {
    resource: "expenses",
    pageTitle: "Expenses & Vehicle Costs",
    tabs: [
      { key: "Expenses Ledger", label: "Expenses Ledger", description: "Daily expense entries & vouchers" },
      { key: "Expense Categories & Budgets", label: "Categories & Budgets", description: "Monthly category limits & spend" },
      { key: "Vehicle & Agency", label: "Vehicle & Agency", description: "Vehicle fuel, service & fixed assets" },
    ],
  },
  {
    resource: "assets",
    pageTitle: "Agency Assets & P&L",
    tabs: [
      { key: "overview", label: "P&L Overview", description: "High-level agency asset & profit overview" },
      { key: "payments", label: "Company Payments", description: "Oil company payment tracking" },
      { key: "expenses", label: "Expenses & OpEx", description: "Operating cost breakdown" },
      { key: "physical", label: "Physical Assets", description: "Equipment & vehicle capital assets" },
      { key: "stock", label: "Stock & Payroll", description: "Valuation of stock & payroll liabilities" },
    ],
  },
  {
    resource: "attendance",
    pageTitle: "Staff Attendance & GPS Map",
    tabs: [
      { key: "summary", label: "Today's Summary", description: "Live daily punch-in/out roster" },
      { key: "map", label: "Live Map View", description: "Geo-tagged punch locations on map" },
      { key: "heatmap", label: "Calendar & Heatmap", description: "Monthly attendance matrix & heatmap" },
      { key: "shifts", label: "Shifts & Regularization", description: "Work shifts & regularization approvals" },
      { key: "reports", label: "Analytics & Reports", description: "Attendance trends & export reports" },
    ],
  },
  {
    resource: "leaves",
    pageTitle: "Leave Management",
    tabs: [
      { key: "requests", label: "Leave Requests", description: "Pending & historical leave applications" },
      { key: "summary", label: "Employee Summary", description: "Leave balances per employee" },
      { key: "today", label: "On Leave Today", description: "Staff currently on approved leave" },
    ],
  },
  {
    resource: "analytics",
    pageTitle: "Analytics & Intelligence",
    tabs: [
      { key: "overview", label: "P&L Overview", description: "Revenue, margin & category split" },
      { key: "delivery", label: "Delivery Performance", description: "Delivery boy productivity & volumes" },
      { key: "customers", label: "Top Customers", description: "Highest-volume & credit customers" },
      { key: "inventory", label: "Inventory", description: "Stock movement & product share" },
    ],
  },
  {
    resource: "security",
    pageTitle: "Security & Access Gateway",
    tabs: [
      { key: "2fa", label: "Two-Factor Auth", description: "2FA authenticator setup & backup codes" },
      { key: "requests", label: "Credential Requests", description: "Staff password/email change requests" },
      { key: "rbac", label: "Access & Roles", description: "Role & tab permission configuration" },
    ],
  },
];

export const PAGE_TAB_MAP: Record<string, PageTabConfig> = Object.fromEntries(
  PAGE_TAB_REGISTRY.map((cfg) => [cfg.resource, cfg])
);

export function getPageTabConfig(resource: string): PageTabConfig | undefined {
  return PAGE_TAB_MAP[resource];
}

/**
 * Filters a list of tab configs or keys based on permitted tab keys.
 * Undefined/null allowedTabKeys means unrestricted (admin or default backward-compat).
 */
export function filterTabsByAccess<T extends { key?: string; id?: string }>(
  items: readonly T[],
  allowedTabKeys: string[] | null | undefined
): T[] {
  if (!allowedTabKeys) return [...items];
  const allowedSet = new Set(allowedTabKeys);
  return items.filter((item) => {
    const k = item.key ?? item.id ?? "";
    return allowedSet.has(k);
  });
}

/**
 * Returns a safe active tab key guaranteed to be inside `allowedTabKeys` (when provided).
 */
export function resolveSafeActiveTab<T extends string>(
  currentTab: T,
  allTabKeys: readonly T[],
  allowedTabKeys: string[] | null | undefined
): T | null {
  if (!allowedTabKeys) return currentTab;
  const allowedSet = new Set(allowedTabKeys);
  if (allowedSet.has(currentTab)) return currentTab;
  const firstAllowed = allTabKeys.find((k) => allowedSet.has(k));
  return firstAllowed ?? null;
}

