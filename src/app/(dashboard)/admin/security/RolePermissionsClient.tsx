"use client";

import { useState, useEffect, useTransition, useMemo, Fragment } from "react";
import {
  ShieldAlert, Save, RefreshCw, Check, AlertCircle, Trash2, Eye,
  Search, CheckCircle2, Filter, Lock,
  Boxes, Warehouse, Truck, Users, Receipt, ShoppingCart, CreditCard,
  ShieldCheck, FileText, Wallet, BarChart3, CalendarDays, BookOpen,
  TrendingUp, FileDown, FolderOpen, MessageSquarePlus, Building2,
  KeyRound, Car, PieChart, Clock, LayoutDashboard, X, Sparkles,
  Calculator, FileSpreadsheet, Banknote, BadgeDollarSign, Palette, UserCheck, Globe, Settings,
  ChevronDown, ChevronRight, Layers, UserCog
} from "lucide-react";
import { getRolePermissions, savePermissionsBatch, clearUserPermissionOverrides } from "@/app/actions/rbac";
import { deleteCustomRole } from "@/app/actions/staff";
import { PAGE_TAB_REGISTRY, getPageTabConfig, tabActionKey } from "@/lib/rbac-tabs";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { CustomSelect } from "@/components/ui/CustomSelect";

export type ModuleCategory =
  | "Operations"
  | "Accounts"
  | "Finance"
  | "People"
  | "Intelligence"
  | "Customer Portal"
  | "Enterprise";

export interface ResourceItem {
  key: string;
  label: string;
  category: ModuleCategory;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ROLES: { key: string; label: string; baseRole?: string }[] = [
  { key: "MANAGER", label: "Manager" },
  { key: "STAFF", label: "Office Staff" },
  { key: "GODOWN_KEEPER", label: "Godown Keeper" },
  { key: "CASHIER", label: "Cashier" },
  { key: "DELIVERY_BOY", label: "Delivery Boy" },
];

export const RESOURCES: ResourceItem[] = [
  // Operations
  { key: "dailySheet", label: "Daily Cylinder Reconciliation Sheet", category: "Operations", description: "Daily cylinder delivery, full/empty return calculator and vehicle tallies", icon: Calculator },
  { key: "monthlyRecords", label: "Monthly Master Executive Ledger", category: "Operations", description: "Monthly P&L, driver cylinder distribution, payroll advances & stock audit", icon: FileSpreadsheet },
  { key: "stock", label: "Daily Stock Register & Tally", category: "Operations", description: "Daily cylinder opening, arrivals, vehicle dispatches & closing tallies", icon: BookOpen },
  { key: "inventory", label: "Office Cylinder Stock", category: "Operations", description: "Direct office cylinder counts and physical floor inventory logs", icon: Boxes },
  { key: "godown", label: "Godown & Yard Management", category: "Operations", description: "Godown tanker/truck arrival, bulk receipt and empty cylinder movements", icon: Warehouse },
  { key: "godownDayEnd", label: "Godown Day-End Stock Closing", category: "Operations", description: "End-of-day physical cylinder stock declaration across godown, vehicles, and other locations", icon: ShieldCheck },
  { key: "cylinderClosings", label: "Cylinder Closing & Returns", category: "Operations", description: "Delivery boy cylinder return form, godown product verification & Admin/Manager final confirmation", icon: BookOpen },
  { key: "deliveryRequests", label: "Vehicle Loading Requests", category: "Operations", description: "Delivery boy cylinder requests, godown acceptance & vehicle loading", icon: Truck },
  { key: "deliveryCount", label: "Delivery Count Requests (Driver)", category: "Operations", description: "Delivery boy daily cylinder count requests submitted before vehicle loading", icon: Calculator },
  { key: "vehicles", label: "Delivery Fleet Management", category: "Operations", description: "Internal trucks, three-wheelers, odometer & fuel tracking records", icon: Car },
  { key: "deliveries", label: "Cylinder Delivery Records", category: "Operations", description: "Daily customer delivery execution, SV/TV dispatches & cylinder handovers", icon: Truck },
  { key: "myDeliveries", label: "My Deliveries Execution (Driver)", category: "Operations", description: "Assigned delivery runs, customer doorstep collection, and delivery proof capture", icon: Truck },
  { key: "deliveryPlan", label: "Delivery Route Planning", category: "Operations", description: "Route assignments, trip planning and delivery schedules", icon: Truck },
  { key: "deliveryLedger", label: "Delivery Boy Ledger", category: "Operations", description: "Per-delivery boy cylinder dispatch log, cash collection and payment ledger", icon: BookOpen },
  { key: "monthlyReport", label: "Delivery Boy Monthly Report", category: "Operations", description: "Monthly delivery boy performance, delivered cylinders, and cash summary", icon: BarChart3 },

  // Accounts & Sales
  { key: "customers", label: "Customer Account Profiles", category: "Accounts", description: "Customer master records, addresses, connection numbers & KYC", icon: Users },
  { key: "transactions", label: "Office Cash Transactions", category: "Accounts", description: "Over-the-counter payments, customer receipts and office cash book", icon: Receipt },
  { key: "commercialSales", label: "Commercial Sales & Invoicing", category: "Accounts", description: "19kg commercial cylinder sales, hotel/bulk customer orders & invoices", icon: ShoppingCart },
  { key: "creditLedger", label: "Customer Credit Ledger", category: "Accounts", description: "Customer credit balances, payment collection schedules and dues", icon: CreditCard },
  { key: "regulators", label: "Regulator Inventory & Ledger", category: "Accounts", description: "DPR regulator security deposits, replacements and returns", icon: ShieldCheck },
  { key: "gstInvoices", label: "GST Tax Invoices & B2B Billing", category: "Accounts", description: "B2B and B2C GST compliant invoices, HSN summaries and PDF printing", icon: FileText },
  { key: "products", label: "Product & Pricing Catalog", category: "Accounts", description: "Cylinder variants, retail pricing, deposits and product definitions", icon: Boxes },

  // Finance & Banking
  { key: "accounts", label: "Finance Dashboard & Overview", category: "Finance", description: "Agency bank accounts, personal finance KPIs and consolidated cash overview", icon: LayoutDashboard },
  { key: "personalAccounts", label: "Personal Accounts & Ledgers", category: "Finance", description: "Personal cash/bank wallets, udhaari ledgers, cheques, FD & loan records", icon: Wallet },
  { key: "agencyAccount", label: "Agency Bank Account & Drawings", category: "Finance", description: "Agency primary bank statements, transaction sync ledger and owner drawings", icon: Building2 },
  { key: "fundTransfer", label: "Internal Fund Transfers", category: "Finance", description: "Transfer funds between personal accounts and agency cash/bank accounts", icon: Banknote },
  { key: "taxSummary", label: "Tax & ITR Financial Summary", category: "Finance", description: "Annual income tax, GST reconciliation and ITR summary reports", icon: FileSpreadsheet },
  { key: "cashierVerification", label: "Cashier Cash & Payment Verification", category: "Finance", description: "Verify Manager-approved cash denominations & digital apps (PhonePe, GPay, Paytm, Paybook), edit mismatches & submit reports", icon: UserCheck },
  { key: "salaries", label: "Employee Salary & Drawings", category: "Finance", description: "Monthly payroll profiles, salary slips, advances and partner drawings", icon: Wallet },
  { key: "mySalary", label: "My Salary & Pay Slips", category: "Finance", description: "Personal salary view, pay slips, advances and drawing history", icon: Banknote },
  { key: "expenses", label: "Expenses & Vehicle Fuel Costs", category: "Finance", description: "Office petty cash, vehicle maintenance, fuel bills and operational expenses", icon: BarChart3 },
  { key: "myExpenses", label: "My Expense Claims", category: "Finance", description: "Personal expense submissions, vehicle bills and reimbursement claims", icon: Receipt },
  { key: "expenseCategories", label: "Expense Category Configuration", category: "Finance", description: "Manage expense categories, monthly budgets and category-wise tracking", icon: FolderOpen },
  { key: "companyPayments", label: "Oil Company Payments", category: "Finance", description: "Indane/Bharat/HPCL purchase payments, bank drafts and company ledgers", icon: Building2 },
  { key: "assets", label: "Agency Assets Management", category: "Finance", description: "Physical machinery, furniture, computers and asset depreciation", icon: PieChart },
  { key: "dailyClosings", label: "EOD Summary Cash Closings", category: "Finance", description: "End-of-day cash reconciliation, cashier handovers and closing balances", icon: BookOpen },

  // People & Workforce
  { key: "staff", label: "Staff KYC & Logins", category: "People", description: "Staff accounts, passwords, Aadhaar/PAN documents and role assignments", icon: Users },
  { key: "attendance", label: "Staff Attendance & GPS Map", category: "People", description: "Daily selfie punch-in, geo-fenced coordinates and live tracking map", icon: Clock },
  { key: "myAttendance", label: "My Attendance & Punch-In", category: "People", description: "Personal punch-in/out logs, selfie attendance and GPS tracking", icon: Clock },
  { key: "leaves", label: "Leave Approval Workflow", category: "People", description: "Staff leave applications, vacation approvals and attendance adjustments", icon: CalendarDays },
  { key: "approvals", label: "Daily Summary & Request Approvals", category: "People", description: "Managerial and administrative approvals for daily sheets and requests", icon: BookOpen },

  // Intelligence & Reports
  { key: "analytics", label: "Analytics & Intelligence Reports", category: "Intelligence", description: "Executive KPI reports, sales trends, delivery heatmaps & leak audits", icon: TrendingUp },
  { key: "export", label: "Data & Reports Export", category: "Intelligence", description: "Exporting transactions, customer ledgers and tax data to Excel/CSV", icon: FileDown },
  { key: "paymentReceipts", label: "Payment Receipt PDFs", category: "Intelligence", description: "Thermal receipt printer outputs, customer receipts and billing PDFs", icon: Receipt },
  { key: "documents", label: "KYC & Document Vault", category: "Intelligence", description: "Archived customer and staff KYC proof documents and ID scans", icon: FolderOpen },
  { key: "complaints", label: "Customer Complaint Logs", category: "Intelligence", description: "Leakage emergencies, delivery complaints and resolution ticketing", icon: MessageSquarePlus },

  // Customer Portal
  { key: "customerPortal", label: "Customer Self-Service Portal", category: "Customer Portal", description: "Customer-facing portal access — delivery history, credit balance, complaints and receipts", icon: Globe },

  // Enterprise & Security
  { key: "branches", label: "Multi-Branch Support", category: "Enterprise", description: "Branch switches, multi-location godown tracking and agency partitions", icon: Building2 },
  { key: "billing", label: "Subscription & Billing Plans", category: "Enterprise", description: "Agency subscription tier, payment history and plan upgrades", icon: BadgeDollarSign },
  { key: "branding", label: "Branding & Theme Configuration", category: "Enterprise", description: "Agency logo, color scheme, receipt branding and UI customization", icon: Palette },
  { key: "accessManagement", label: "Access & Role Management", category: "Enterprise", description: "RBAC permission matrix, custom roles and staff access control", icon: UserCheck },
  { key: "apiKeys", label: "External Developer API Gateway", category: "Enterprise", description: "API keys, webhook configurations and third-party ERP integrations", icon: KeyRound },
  { key: "apiDocs", label: "API Documentation Explorer", category: "Enterprise", description: "Interactive developer API endpoints, schemas and webhook payload reference", icon: FileText },
  { key: "security", label: "2FA & Security Audits", category: "Enterprise", description: "Two-factor authentication, login session audit logs and access alerts", icon: ShieldCheck },
];

const CATEGORIES: { key: "ALL" | ModuleCategory; label: string }[] = [
  { key: "ALL", label: "All Modules" },
  { key: "Operations", label: "Operations & Stock" },
  { key: "Accounts", label: "Accounts & Sales" },
  { key: "Finance", label: "Finance & Banking" },
  { key: "People", label: "People & HR" },
  { key: "Intelligence", label: "Intelligence & Reports" },
  { key: "Customer Portal", label: "Customer Portal" },
  { key: "Enterprise", label: "Enterprise & Security" },
];

const ACTIONS = [
  { key: "read", label: "Read / View", desc: "View records, search and open details" },
  { key: "create", label: "Create / Add", desc: "Submit new entries and transactions" },
  { key: "update", label: "Edit / Update", desc: "Modify existing records and approvals" },
  { key: "delete", label: "Delete", desc: "Remove or cancel records" },
];

const DEFAULT_PERMISSIONS_STATIC: Record<string, Record<string, string[]>> = {
  MANAGER: {
    dailySheet: ["create", "read", "update"],
    monthlyRecords: ["create", "read", "update"],
    stock: ["create", "read", "update"],
    inventory: ["create", "read", "update"],
    godown: ["create", "read", "update"],
    deliveryRequests: ["create", "read", "update"],
    vehicles: ["create", "read", "update"],
    deliveries: ["create", "read", "update"],
    deliveryPlan: ["create", "read", "update"],
    deliveryLedger: ["read"],
    customers: ["create", "read", "update"],
    transactions: ["create", "read", "update"],
    commercialSales: ["create", "read", "update"],
    creditLedger: ["create", "read", "update"],
    regulators: ["create", "read", "update"],
    gstInvoices: ["create", "read", "update"],
    products: ["read"],
    accounts: ["read"],
    salaries: ["read"],
    mySalary: ["read"],
    expenses: ["create", "read"],
    myExpenses: ["create", "read"],
    expenseCategories: ["create", "read", "update"],
    companyPayments: ["create", "read", "update"],
    assets: ["create", "read", "update"],
    dailyClosings: ["create", "read", "update"],
    cashierVerification: ["read", "update"],
    cylinderClosings: ["create", "read", "update"],
    godownDayEnd: ["read", "update"],
    staff: ["read"],
    attendance: ["create", "read", "update"],
    myAttendance: ["create", "read"],
    leaves: ["create", "read", "update"],
    approvals: ["create", "read", "update"],
    analytics: ["read"],
    export: ["read"],
    paymentReceipts: ["create", "read"],
    documents: ["create", "read"],
    complaints: ["create", "read", "update"],
    customerPortal: ["create", "read", "update"],
    branches: ["read"],
    billing: ["read"],
    branding: ["read"],
    accessManagement: ["read"],
  },
  GODOWN_KEEPER: {
    dailySheet: ["create", "read", "update"],
    monthlyRecords: ["create", "read", "update"],
    godown: ["create", "read", "update"],
    godownDayEnd: ["create", "read", "update"],
    cylinderClosings: ["create", "read", "update"],
    stock: ["create", "read", "update"],
    deliveryRequests: ["create", "read", "update"],
    vehicles: ["create", "read", "update"],
    deliveries: ["create", "read", "update"],
    inventory: ["read", "update"],
    deliveryPlan: ["read"],
    approvals: ["read", "update"],
    leaves: ["create", "read"],
    attendance: ["create", "read"],
    myAttendance: ["create", "read"],
    expenses: ["create", "read"],
    myExpenses: ["create", "read"],
    salaries: ["read"],
    mySalary: ["read"],
  },
  CASHIER: {
    customers: ["create", "read", "update"],
    transactions: ["create", "read"],
    commercialSales: ["create", "read"],
    creditLedger: ["create", "read"],
    regulators: ["create", "read"],
    gstInvoices: ["create", "read"],
    inventory: ["read"],
    stock: ["read"],
    dailyClosings: ["create", "read"],
    cashierVerification: ["create", "read", "update"],
    expenses: ["create", "read"],
    myExpenses: ["create", "read"],
    salaries: ["read"],
    mySalary: ["read"],
    paymentReceipts: ["create", "read"],
    customerPortal: ["read"],
    attendance: ["create", "read"],
    myAttendance: ["create", "read"],
    leaves: ["create", "read"],
  },
  STAFF: {
    dailySheet: ["create", "read", "update"],
    monthlyRecords: ["create", "read", "update"],
    customers: ["create", "read", "update"],
    transactions: ["create", "read"],
    commercialSales: ["create", "read"],
    creditLedger: ["create", "read"],
    regulators: ["create", "read"],
    gstInvoices: ["create", "read"],
    inventory: ["read"],
    stock: ["create", "read", "update"],
    attendance: ["create", "read"],
    myAttendance: ["create", "read"],
    leaves: ["create", "read"],
    salaries: ["read"],
    mySalary: ["read"],
    myExpenses: ["create", "read"],
    paymentReceipts: ["create", "read"],
    customerPortal: ["create", "read"],
  },
  DELIVERY_BOY: {
    deliveries: ["read", "update"],
    myDeliveries: ["read", "update"],
    cylinderClosings: ["create", "read", "update"],
    deliveryRequests: ["create", "read"],
    deliveryCount: ["create", "read"],
    deliveryPlan: ["read"],
    deliveryLedger: ["create", "read", "update"],
    monthlyReport: ["read"],
    attendance: ["create", "read"],
    myAttendance: ["create", "read"],
    myExpenses: ["create", "read"],
    leaves: ["create", "read"],
    salaries: ["read"],
    mySalary: ["read"],
  },
};

interface StaffUserOption {
  id: string;
  name: string;
  email: string;
  role: string;
  customRole: string | null;
  customRoleId: string | null;
}

interface UserOverrideEntry {
  userId: string;
  resource: string;
  action: string;
  isAllowed: boolean;
}

function getAllActionsForResource(resKey: string): string[] {
  const base = ACTIONS.map((a) => a.key);
  const tabCfg = getPageTabConfig(resKey);
  if (!tabCfg) return base;
  return [...base, ...tabCfg.tabs.map((t) => tabActionKey(t.key))];
}

export function RolePermissionsClient() {
  const confirm = useConfirm();
  const [allRoles, setAllRoles] = useState<{ key: string; label: string; baseRole?: string }[]>(ROLES);
  const [activeRole, setActiveRole] = useState<string>("MANAGER");
  const [targetScope, setTargetScope] = useState<"ROLE" | "USER">("ROLE");
  const [staffUsers, setStaffUsers] = useState<StaffUserOption[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [dbOverrides, setDbOverrides] = useState<{ role: string; resource: string; action: string; isAllowed: boolean }[]>([]);
  const [dbUserOverrides, setDbUserOverrides] = useState<UserOverrideEntry[]>([]);
  const [matrixState, setMatrixState] = useState<Record<string, Record<string, Record<string, boolean>>>>({});
  const [userMatrixState, setUserMatrixState] = useState<Record<string, Record<string, Record<string, boolean>>>>({});
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Management View Mode: Module CRUD Matrix vs Page Tab Management
  const [managementSection, setManagementSection] = useState<"modules" | "tabs">("modules");
  const [selectedTabPage, setSelectedTabPage] = useState<string>(PAGE_TAB_REGISTRY[0]?.resource ?? "approvals");
  const [expandedTabRows, setExpandedTabRows] = useState<Record<string, boolean>>({});

  // Filters & Search
  const [selectedCategory, setSelectedCategory] = useState<"ALL" | ModuleCategory>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCustomOnly, setFilterCustomOnly] = useState(false);

  // Preview Mode State
  const [previewModalOpen, setPreviewModalOpen] = useState(false);

  const getRoleBaselineAction = (
    roleKey: string,
    baseRole: string | undefined,
    resKey: string,
    actKey: string,
    overridesList: { role: string; resource: string; action: string; isAllowed: boolean }[]
  ): boolean => {
    const dbOverride = overridesList.find(
      (o) => o.role === roleKey && o.resource === resKey && o.action === actKey
    );
    if (dbOverride !== undefined) return dbOverride.isAllowed;
    if (actKey.startsWith("tab:")) return true;
    const baseTemplate = baseRole || roleKey;
    const defaults = DEFAULT_PERMISSIONS_STATIC[baseTemplate] || {};
    const allowedActions = defaults[resKey] || [];
    return allowedActions.includes(actKey);
  };

  const loadPermissions = async () => {
    setIsLoading(true);
    const result = await getRolePermissions();
    if ("error" in result) {
      setMessage({ type: "error", text: result.error || "Failed to load permissions" });
      setIsLoading(false);
      return;
    }

    const overrides = result.overrides || [];
    setDbOverrides(overrides);

    const userOvs = (result.userOverrides || []) as UserOverrideEntry[];
    setDbUserOverrides(userOvs);

    const users = (result.staffUsers || []) as StaffUserOption[];
    setStaffUsers(users);
    if (users.length > 0 && !selectedUserId) {
      setSelectedUserId(users[0].id);
    }

    const customRoles = result.customRoles || [];
    const mappedCustom = customRoles.map((cr: { id: string; name: string; baseRole: string }) => ({
      key: cr.id,
      label: cr.name,
      baseRole: cr.baseRole,
    }));
    const updatedRoles = [...ROLES, ...mappedCustom];
    setAllRoles(updatedRoles);

    // Build Role Matrix: Role -> Resource -> Action (CRUD + tab:*) -> boolean
    const initialMatrix: Record<string, Record<string, Record<string, boolean>>> = {};
    updatedRoles.forEach((r) => {
      initialMatrix[r.key] = {};
      RESOURCES.forEach((res) => {
        initialMatrix[r.key][res.key] = {};
        getAllActionsForResource(res.key).forEach((actKey) => {
          initialMatrix[r.key][res.key][actKey] = getRoleBaselineAction(
            r.key,
            r.baseRole,
            res.key,
            actKey,
            overrides
          );
        });
      });
    });

    // Build Per-User Matrix: UserId -> Resource -> Action (CRUD + tab:*) -> boolean
    const initialUserMatrix: Record<string, Record<string, Record<string, boolean>>> = {};
    users.forEach((u) => {
      initialUserMatrix[u.id] = {};
      const userEffectiveRoleKey = u.customRoleId || u.role;
      RESOURCES.forEach((res) => {
        initialUserMatrix[u.id][res.key] = {};
        getAllActionsForResource(res.key).forEach((actKey) => {
          const explicitUserOv = userOvs.find(
            (uo) => uo.userId === u.id && uo.resource === res.key && uo.action === actKey
          );
          if (explicitUserOv !== undefined) {
            initialUserMatrix[u.id][res.key][actKey] = explicitUserOv.isAllowed;
          } else {
            initialUserMatrix[u.id][res.key][actKey] =
              initialMatrix[userEffectiveRoleKey]?.[res.key]?.[actKey] ??
              getRoleBaselineAction(u.role, undefined, res.key, actKey, overrides);
          }
        });
      });
    });

    setMatrixState(initialMatrix);
    setUserMatrixState(initialUserMatrix);
    setIsLoading(false);
  };

  // Initialize and load overrides
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadPermissions();
  }, []);

  const currentScopeMatrix = targetScope === "USER" ? userMatrixState[selectedUserId] || {} : matrixState[activeRole] || {};

  const handleToggle = (_role: string, resource: string, action: string) => {
    if (targetScope === "USER") {
      if (!selectedUserId) return;
      setUserMatrixState((prev) => {
        const current = prev[selectedUserId]?.[resource]?.[action];
        return {
          ...prev,
          [selectedUserId]: {
            ...prev[selectedUserId],
            [resource]: {
              ...prev[selectedUserId]?.[resource],
              [action]: !current,
            },
          },
        };
      });
      return;
    }

    setMatrixState((prev) => {
      const current = prev[activeRole]?.[resource]?.[action];
      return {
        ...prev,
        [activeRole]: {
          ...prev[activeRole],
          [resource]: {
            ...prev[activeRole]?.[resource],
            [action]: !current,
          },
        },
      };
    });
  };

  const handleSetMultipleTabs = (resource: string, allowed: boolean, resetToDefault = false) => {
    const tabCfg = getPageTabConfig(resource);
    if (!tabCfg) return;

    if (targetScope === "USER") {
      if (!selectedUserId) return;
      const u = staffUsers.find((s) => s.id === selectedUserId);
      const userEffectiveRoleKey = u ? (u.customRoleId || u.role) : "STAFF";
      setUserMatrixState((prev) => {
        const nextRes = { ...(prev[selectedUserId]?.[resource] || {}) };
        for (const t of tabCfg.tabs) {
          const actKey = tabActionKey(t.key);
          nextRes[actKey] = resetToDefault
            ? (matrixState[userEffectiveRoleKey]?.[resource]?.[actKey] ?? true)
            : allowed;
        }
        return {
          ...prev,
          [selectedUserId]: {
            ...prev[selectedUserId],
            [resource]: nextRes,
          },
        };
      });
      return;
    }

    setMatrixState((prev) => {
      const nextRes = { ...(prev[activeRole]?.[resource] || {}) };
      for (const t of tabCfg.tabs) {
        const actKey = tabActionKey(t.key);
        nextRes[actKey] = resetToDefault ? true : allowed;
      }
      return {
        ...prev,
        [activeRole]: {
          ...prev[activeRole],
          [resource]: nextRes,
        },
      };
    });
  };

  // Batch actions for current category or role
  const handleBatchCategory = (actionType: "GRANT_READ" | "GRANT_ALL" | "REVOKE_ALL" | "RESET_DEFAULTS") => {
    const activeRoleObj = allRoles.find((r) => r.key === activeRole);
    const baseTemplate = activeRoleObj?.baseRole || activeRole;
    const defaults = DEFAULT_PERMISSIONS_STATIC[baseTemplate] || {};

    const targetResources = RESOURCES.filter(
      (r) => selectedCategory === "ALL" || r.category === selectedCategory
    );

    if (targetScope === "USER") {
      if (!selectedUserId) return;
      const u = staffUsers.find((s) => s.id === selectedUserId);
      const effRole = u ? (u.customRoleId || u.role) : "STAFF";
      setUserMatrixState((prev) => {
        const updatedUser = { ...(prev[selectedUserId] || {}) };
        targetResources.forEach((res) => {
          const row = { ...(updatedUser[res.key] || {}) };
          getAllActionsForResource(res.key).forEach((actKey) => {
            if (actionType === "GRANT_READ") {
              if (actKey === "read") row[actKey] = true;
            } else if (actionType === "GRANT_ALL") {
              row[actKey] = true;
            } else if (actionType === "REVOKE_ALL") {
              row[actKey] = false;
            } else if (actionType === "RESET_DEFAULTS") {
              row[actKey] = matrixState[effRole]?.[res.key]?.[actKey] ?? (actKey.startsWith("tab:") ? true : false);
            }
          });
          updatedUser[res.key] = row;
        });
        return { ...prev, [selectedUserId]: updatedUser };
      });
      return;
    }

    setMatrixState((prev) => {
      const updatedRoleMatrix = { ...(prev[activeRole] || {}) };

      targetResources.forEach((res) => {
        const row = { ...(updatedRoleMatrix[res.key] || {}) };

        getAllActionsForResource(res.key).forEach((actKey) => {
          if (actionType === "GRANT_READ") {
            if (actKey === "read") row[actKey] = true;
          } else if (actionType === "GRANT_ALL") {
            row[actKey] = true;
          } else if (actionType === "REVOKE_ALL") {
            row[actKey] = false;
          } else if (actionType === "RESET_DEFAULTS") {
            if (actKey.startsWith("tab:")) {
              row[actKey] = true;
            } else {
              const allowedInDefaults = defaults[res.key] || [];
              row[actKey] = allowedInDefaults.includes(actKey);
            }
          }
        });

        updatedRoleMatrix[res.key] = row;
      });

      return {
        ...prev,
        [activeRole]: updatedRoleMatrix,
      };
    });
  };

  // Calculate customized overrides count (both role + user overrides)
  const unsavedDiffsCount = useMemo(() => {
    let diffs = 0;
    allRoles.forEach((r) => {
      RESOURCES.forEach((res) => {
        getAllActionsForResource(res.key).forEach((actKey) => {
          const val = matrixState[r.key]?.[res.key]?.[actKey];
          const baseTemplate = r.baseRole || r.key;
          const defaults = DEFAULT_PERMISSIONS_STATIC[baseTemplate] || {};
          const wasAllowedByDefault = actKey.startsWith("tab:")
            ? true
            : (defaults[res.key] || []).includes(actKey);

          const existingOverride = dbOverrides.find(
            (o) => o.role === r.key && o.resource === res.key && o.action === actKey
          );

          if (existingOverride !== undefined) {
            if (val !== existingOverride.isAllowed) diffs++;
          } else {
            if (val !== wasAllowedByDefault) diffs++;
          }
        });
      });
    });

    staffUsers.forEach((u) => {
      const effRoleKey = u.customRoleId || u.role;
      RESOURCES.forEach((res) => {
        getAllActionsForResource(res.key).forEach((actKey) => {
          const val = userMatrixState[u.id]?.[res.key]?.[actKey];
          const roleVal = matrixState[effRoleKey]?.[res.key]?.[actKey] ?? (actKey.startsWith("tab:") ? true : false);
          const existingUserOv = dbUserOverrides.find(
            (uo) => uo.userId === u.id && uo.resource === res.key && uo.action === actKey
          );
          if (existingUserOv !== undefined) {
            if (val !== existingUserOv.isAllowed) diffs++;
          } else {
            if (val !== roleVal) diffs++;
          }
        });
      });
    });

    return diffs;
  }, [allRoles, matrixState, dbOverrides, staffUsers, userMatrixState, dbUserOverrides]);

  const handleSave = () => {
    setMessage(null);
    startTransition(async () => {
      const updates: { role: string; resource: string; action: string; isAllowed: boolean }[] = [];
      const userUpdates: { userId: string; resource: string; action: string; isAllowed: boolean }[] = [];

      allRoles.forEach((r) => {
        RESOURCES.forEach((res) => {
          getAllActionsForResource(res.key).forEach((actKey) => {
            const val = matrixState[r.key]?.[res.key]?.[actKey];
            const baseTemplate = r.baseRole || r.key;
            const defaults = DEFAULT_PERMISSIONS_STATIC[baseTemplate] || {};
            const wasAllowedByDefault = actKey.startsWith("tab:")
              ? true
              : (defaults[res.key] || []).includes(actKey);

            const existingOverride = dbOverrides.find(
              (o) => o.role === r.key && o.resource === res.key && o.action === actKey
            );

            if (val !== wasAllowedByDefault || existingOverride !== undefined) {
              updates.push({
                role: r.key,
                resource: res.key,
                action: actKey,
                isAllowed: val ?? false,
              });
            }
          });
        });
      });

      staffUsers.forEach((u) => {
        const effRoleKey = u.customRoleId || u.role;
        RESOURCES.forEach((res) => {
          getAllActionsForResource(res.key).forEach((actKey) => {
            const val = userMatrixState[u.id]?.[res.key]?.[actKey];
            const roleVal = matrixState[effRoleKey]?.[res.key]?.[actKey] ?? (actKey.startsWith("tab:") ? true : false);
            const existingUserOv = dbUserOverrides.find(
              (uo) => uo.userId === u.id && uo.resource === res.key && uo.action === actKey
            );
            if (val !== roleVal || existingUserOv !== undefined) {
              userUpdates.push({
                userId: u.id,
                resource: res.key,
                action: actKey,
                isAllowed: val ?? false,
              });
            }
          });
        });
      });

      if (updates.length === 0 && userUpdates.length === 0) {
        setMessage({ type: "success", text: "No custom overrides to save (all match defaults)." });
        return;
      }

      const res = await savePermissionsBatch(updates, userUpdates);
      if (res.error) {
        setMessage({ type: "error", text: res.error });
      } else {
        setMessage({
          type: "success",
          text: `Saved ${updates.length} role rules & ${userUpdates.length} staff overrides (including tab permissions)!`,
        });
        loadPermissions();
      }
    });
  };

  const handleResetPersonOverrides = async () => {
    if (!selectedUserId) return;
    const person = staffUsers.find((s) => s.id === selectedUserId);
    const ok = await confirm({
      title: `Reset ${person?.name ?? "Staff"} Overrides?`,
      message: `Clear all per-person CRUD and tab overrides for ${person?.name ?? "this user"} so they inherit cleanly from their role?`,
      confirmText: "Reset Overrides",
      cancelText: "Cancel",
      variant: "danger",
    });
    if (!ok) return;

    startTransition(async () => {
      const res = await clearUserPermissionOverrides(selectedUserId);
      if (res.error) {
        setMessage({ type: "error", text: res.error });
      } else {
        setMessage({ type: "success", text: `Cleared person overrides for ${person?.name ?? "staff"}!` });
        loadPermissions();
      }
    });
  };

  const handleDeleteRole = async (roleId: string, roleName: string) => {
    const ok = await confirm({
      title: `Delete Custom Role "${roleName}"?`,
      message: `Are you sure you want to delete the custom role "${roleName}"? Users assigned to this role will revert to inheriting defaults from their base template role.`,
      confirmText: "Delete Role",
      cancelText: "Cancel",
      variant: "danger",
    });
    if (!ok) return;

    setIsLoading(true);
    const res = await deleteCustomRole(roleId);
    if (res.error) {
      setMessage({ type: "error", text: res.error });
      setIsLoading(false);
    } else {
      setMessage({ type: "success", text: `Successfully deleted custom role "${roleName}"!` });
      if (activeRole === roleId) {
        setActiveRole("MANAGER");
      }
      loadPermissions();
    }
  };

  const activePersonObj = staffUsers.find((u) => u.id === selectedUserId);
  const activeRoleObj = allRoles.find((r) => r.key === activeRole);

  // Filtered resources for the active view
  const filteredResources = useMemo(() => {
    const effRole = targetScope === "USER" ? (activePersonObj?.customRoleId || activePersonObj?.role || "STAFF") : activeRole;
    const roleMeta = allRoles.find((r) => r.key === effRole);
    const baseTemplate = roleMeta?.baseRole || effRole;
    const defaults = DEFAULT_PERMISSIONS_STATIC[baseTemplate] || {};

    return RESOURCES.filter((res) => {
      if (selectedCategory !== "ALL" && res.category !== selectedCategory) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const tabCfg = getPageTabConfig(res.key);
        const matchesTab = tabCfg?.tabs.some((t) => t.label.toLowerCase().includes(q));
        const matchesName = res.label.toLowerCase().includes(q) || res.key.toLowerCase().includes(q);
        const matchesDesc = res.description.toLowerCase().includes(q);
        if (!matchesName && !matchesDesc && !matchesTab) return false;
      }

      if (filterCustomOnly) {
        const hasCustomAction = getAllActionsForResource(res.key).some((actKey) => {
          const isChecked = currentScopeMatrix[res.key]?.[actKey] ?? (actKey.startsWith("tab:") ? true : false);
          const defAllowed = actKey.startsWith("tab:") ? true : (defaults[res.key] || []).includes(actKey);
          return isChecked !== defAllowed;
        });
        if (!hasCustomAction) return false;
      }

      return true;
    });
  }, [selectedCategory, searchQuery, filterCustomOnly, targetScope, activePersonObj, activeRole, allRoles, currentScopeMatrix]);

  // Telemetry for active target (role or specific user)
  const activeRoleStats = useMemo(() => {
    let readableCount = 0;
    let fullAccessCount = 0;
    let restrictedCount = 0;
    let totalCustomizedCount = 0;

    const effRole = targetScope === "USER" ? (activePersonObj?.customRoleId || activePersonObj?.role || "STAFF") : activeRole;
    const roleMeta = allRoles.find((r) => r.key === effRole);
    const baseTemplate = roleMeta?.baseRole || effRole;
    const defaults = DEFAULT_PERMISSIONS_STATIC[baseTemplate] || {};
    const activeMat = targetScope === "USER" ? (userMatrixState[selectedUserId] || {}) : (matrixState[activeRole] || {});

    RESOURCES.forEach((res) => {
      const readGranted = activeMat[res.key]?.["read"] || false;
      const createGranted = activeMat[res.key]?.["create"] || false;
      const updateGranted = activeMat[res.key]?.["update"] || false;
      const deleteGranted = activeMat[res.key]?.["delete"] || false;

      if (readGranted && createGranted && updateGranted && deleteGranted) {
        fullAccessCount++;
      } else if (readGranted) {
        readableCount++;
      } else {
        restrictedCount++;
      }

      const hasCustom = getAllActionsForResource(res.key).some((actKey) => {
        const isChecked = activeMat[res.key]?.[actKey] ?? (actKey.startsWith("tab:") ? true : false);
        const defAllowed = actKey.startsWith("tab:") ? true : (defaults[res.key] || []).includes(actKey);
        return isChecked !== defAllowed;
      });
      if (hasCustom) totalCustomizedCount++;
    });

    return {
      readableCount,
      fullAccessCount,
      restrictedCount,
      totalCustomizedCount,
      totalModules: RESOURCES.length,
    };
  }, [targetScope, activePersonObj, selectedUserId, userMatrixState, activeRole, matrixState, allRoles]);

  if (isLoading) {
    return (
      <div className="p-12 text-center text-sm text-slate-500 dark:text-slate-400 bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800">
        <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-3 text-blue-600 dark:text-blue-400" />
        <p className="font-semibold text-slate-900 dark:text-white">Loading Access Management Matrix...</p>
        <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">Retrieving agency roles, permissions and override policies</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* ── Top Header & Telemetry Banner ── */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 border-t-2 bg-white dark:bg-[#0F172A] p-4 sm:p-5 space-y-4" style={{ borderTopColor: "#2563EB" }}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/60">
              <ShieldAlert className="w-3.5 h-3.5" />
              Enterprise RBAC &amp; Security Gateway
            </div>
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">Role Access &amp; Permission Management</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl leading-relaxed">
              Fine-tune operational access for all system and custom staff roles. Toggle capabilities across all <span className="font-mono tabular-nums">{RESOURCES.length}</span> system modules or inspect the live role preview.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setPreviewModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold transition cursor-pointer"
              title="Preview exact sidebar experience and access summary for this role"
            >
              <Eye className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Role View Preview
            </button>
            <button
              onClick={handleSave}
              disabled={isPending || unsavedDiffsCount === 0}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-semibold transition cursor-pointer ${
                unsavedDiffsCount > 0
                  ? "bg-blue-600 hover:bg-blue-700 text-white"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 cursor-not-allowed"
              }`}
            >
              {isPending ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Save Changes {unsavedDiffsCount > 0 ? `(${unsavedDiffsCount})` : ""}
            </button>
          </div>
        </div>

        {/* Telemetry Pills for Selected Role */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="bg-slate-50/70 dark:bg-slate-900/60 rounded-lg p-3 border border-slate-200 dark:border-slate-800 border-t-2" style={{ borderTopColor: "#475569" }}>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 uppercase font-semibold tracking-wider block">Configured For</span>
            <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
              {targetScope === "USER" ? (activePersonObj?.name ?? "Specific Staff") : activeRoleObj?.label}
            </p>
          </div>
          <div className="bg-slate-50/70 dark:bg-slate-900/60 rounded-lg p-3 border border-slate-200 dark:border-slate-800 border-t-2" style={{ borderTopColor: "#10B981" }}>
            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 uppercase font-semibold tracking-wider block">Full Access Modules</span>
            <p className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 mt-0.5">
              {activeRoleStats.fullAccessCount} <span className="text-xs text-slate-400 dark:text-slate-500">/ {activeRoleStats.totalModules}</span>
            </p>
          </div>
          <div className="bg-slate-50/70 dark:bg-slate-900/60 rounded-lg p-3 border border-slate-200 dark:border-slate-800 border-t-2" style={{ borderTopColor: "#2563EB" }}>
            <span className="text-[11px] text-blue-700 dark:text-blue-400 uppercase font-semibold tracking-wider block">Read-Only / Partial</span>
            <p className="text-base font-bold font-mono tabular-nums text-blue-700 dark:text-blue-300 mt-0.5">{activeRoleStats.readableCount}</p>
          </div>
          <div className="bg-slate-50/70 dark:bg-slate-900/60 rounded-lg p-3 border border-slate-200 dark:border-slate-800 border-t-2" style={{ borderTopColor: "#D97706" }}>
            <span className="text-[11px] text-amber-700 dark:text-amber-400 uppercase font-semibold tracking-wider block">Custom Overrides</span>
            <p className="text-base font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300 mt-0.5">
              {activeRoleStats.totalCustomizedCount > 0 ? `${activeRoleStats.totalCustomizedCount} modules` : "Using Defaults"}
            </p>
          </div>
        </div>
      </div>

      {/* ── Role & Specific Staff Selector + Mode Switcher ── */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 flex-1">
            {/* Target Role / Custom Role Dropdown */}
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                Target Role / Custom Role
              </label>
              <div className="flex items-center gap-1.5">
                <div className="flex-1">
                  <CustomSelect
                    size="sm"
                    searchable={true}
                    placeholder="Select Role..."
                    value={activeRole}
                    onChange={(val) => {
                      setTargetScope("ROLE");
                      setActiveRole(val);
                    }}
                    options={allRoles.map((role) => ({
                      value: role.key,
                      label: role.label,
                      subtitle: role.baseRole ? `Based on ${role.baseRole}` : "System Default Role",
                      badge: role.baseRole ? "Custom" : "System",
                      badgeTone: role.baseRole ? "indigo" : "blue",
                    }))}
                  />
                </div>
                {targetScope === "ROLE" && activeRoleObj?.baseRole && (
                  <button
                    type="button"
                    onClick={() => handleDeleteRole(activeRoleObj.key, activeRoleObj.label)}
                    title={`Delete custom role "${activeRoleObj.label}"`}
                    className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 border border-slate-200 dark:border-slate-700 rounded-md transition cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Specific Staff Person Override Dropdown */}
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <UserCog className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                Specific Person Override (Optional)
              </label>
              <div className="flex items-center gap-1.5">
                <div className="flex-1">
                  <CustomSelect
                    size="sm"
                    searchable={true}
                    placeholder={`Role Level (${activeRoleObj?.label ?? activeRole})`}
                    value={targetScope === "USER" ? selectedUserId : ""}
                    onChange={(val) => {
                      if (!val) {
                        setTargetScope("ROLE");
                      } else {
                        setSelectedUserId(val);
                        setTargetScope("USER");
                      }
                    }}
                    options={[
                      {
                        value: "",
                        label: `Role Level (${activeRoleObj?.label ?? activeRole})`,
                        subtitle: "Apply settings to everyone in this role",
                        badge: "Role",
                        badgeTone: "zinc",
                      },
                      ...staffUsers.map((u) => ({
                        value: u.id,
                        label: u.name,
                        subtitle: u.email,
                        badge: u.customRole || u.role,
                        badgeTone: "indigo" as const,
                      })),
                    ]}
                  />
                </div>
                {targetScope === "USER" && selectedUserId && (
                  <button
                    type="button"
                    onClick={handleResetPersonOverrides}
                    disabled={isPending}
                    title="Clear per-person overrides"
                    className="px-2.5 py-2 rounded-md text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 transition cursor-pointer shrink-0"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Sub-View Switch: Module Matrix vs Tab Management */}
          <div className="inline-flex items-center gap-0.5 p-0.5 bg-white dark:bg-slate-900 rounded-md border border-slate-200 dark:border-slate-700 self-start xl:self-end shrink-0">
            <button
              type="button"
              onClick={() => setManagementSection("modules")}
              className={`px-3 py-1.5 rounded text-xs font-semibold transition cursor-pointer ${
                managementSection === "modules"
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              Module Permissions
            </button>
            <button
              type="button"
              onClick={() => setManagementSection("tabs")}
              className={`px-3 py-1.5 rounded text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${
                managementSection === "tabs"
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Tab Management
            </button>
          </div>
        </div>

        {targetScope === "USER" && activePersonObj && (
          <div className="px-3 py-2 rounded-md bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 flex items-center justify-between text-xs text-indigo-900 dark:text-indigo-200">
            <span>
              Customizing individual modules &amp; page tabs for <strong>{activePersonObj.name}</strong> ({activePersonObj.customRole || activePersonObj.role})
            </span>
            <button
              type="button"
              onClick={() => setTargetScope("ROLE")}
              className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
            >
              Switch back to Role
            </button>
          </div>
        )}
      </div>

      {/* ── DEDICATED PAGE TAB MANAGEMENT VIEW ── */}
      {managementSection === "tabs" && (
        <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 border-t-2" style={{ borderTopColor: "#4F46E5" }}>
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                Page Tab Visibility Manager —{" "}
                <span className="text-indigo-700 dark:text-indigo-300">
                  {targetScope === "USER" ? activePersonObj?.name : activeRoleObj?.label}
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Select any multi-tab page from the dropdown to view all its internal tabs and show or hide individual tabs for this role or staff member.
              </p>
            </div>

            {/* Page Selector Dropdown */}
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0">Select Page:</label>
              <div className="w-full sm:w-88">
                <CustomSelect
                  searchable={true}
                  placeholder="Choose a multi-tab page..."
                  value={selectedTabPage}
                  onChange={setSelectedTabPage}
                  options={PAGE_TAB_REGISTRY.map((pg) => {
                    const enabledCount = pg.tabs.filter(
                      (t) => currentScopeMatrix[pg.resource]?.[tabActionKey(t.key)] !== false
                    ).length;
                    const allVisible = enabledCount === pg.tabs.length;
                    return {
                      value: pg.resource,
                      label: pg.pageTitle,
                      subtitle: pg.tabs.map((t) => t.label).join(" · "),
                      badge: `${enabledCount}/${pg.tabs.length}`,
                      badgeTone: enabledCount === 0 ? "rose" : allVisible ? "emerald" : "amber",
                    };
                  })}
                />
              </div>
            </div>
          </div>

          {(() => {
            const pageCfg = getPageTabConfig(selectedTabPage) ?? PAGE_TAB_REGISTRY[0];
            const readAllowed = Boolean(currentScopeMatrix[pageCfg.resource]?.["read"]);
            const enabledCount = pageCfg.tabs.filter(
              (t) => currentScopeMatrix[pageCfg.resource]?.[tabActionKey(t.key)] !== false
            ).length;

            return (
              <div className="p-4 sm:p-5 space-y-4">
                {!readAllowed && (
                  <div className="p-3.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>
                        <strong>Module View Blocked:</strong>{" "}
                        {targetScope === "USER" ? activePersonObj?.name : activeRoleObj?.label} currently does not have{" "}
                        <strong>Read / View</strong> permission on <strong>{pageCfg.pageTitle}</strong>. Grant Read access so they can open this page.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggle(activeRole, pageCfg.resource, "read")}
                      className="px-3 py-1.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs cursor-pointer"
                    >
                      Enable Module View
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Showing all <span className="font-mono tabular-nums">{pageCfg.tabs.length}</span> tabs in <span className="text-indigo-700 dark:text-indigo-300">{pageCfg.pageTitle}</span> (<span className="font-mono tabular-nums">{enabledCount}</span> visible)
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSetMultipleTabs(pageCfg.resource, true)}
                      className="px-3 py-1.5 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/50 text-xs font-semibold cursor-pointer"
                    >
                      Show All Tabs
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetMultipleTabs(pageCfg.resource, false)}
                      className="px-3 py-1.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-xs font-semibold cursor-pointer"
                    >
                      Hide All Tabs
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetMultipleTabs(pageCfg.resource, true, true)}
                      className="px-3 py-1.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      Reset Default
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {pageCfg.tabs.map((tab) => {
                    const actKey = tabActionKey(tab.key);
                    const isVisible = currentScopeMatrix[pageCfg.resource]?.[actKey] !== false;
                    return (
                      <label
                        key={tab.key}
                        className={`p-3.5 rounded-lg border flex items-start justify-between gap-3 cursor-pointer transition-all ${
                          isVisible
                            ? "bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/60 hover:border-emerald-300 dark:hover:border-emerald-700"
                            : "bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 opacity-75 hover:opacity-100"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white">{tab.label}</div>
                          {tab.description && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">{tab.description}</p>
                          )}
                          <span
                            className={`inline-block mt-2 text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                              isVisible
                                ? "bg-emerald-100/80 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"
                                : "bg-rose-100/80 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60"
                            }`}
                          >
                            {isVisible ? "Visible Tab" : "Hidden Tab"}
                          </span>
                        </div>
                        <input
                          type="checkbox"
                          checked={isVisible}
                          onChange={() => handleToggle(activeRole, pageCfg.resource, actKey)}
                          className="w-4 h-4 mt-0.5 accent-emerald-600 cursor-pointer shrink-0"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          <div className="p-4 rounded-b-lg bg-slate-50 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Tip: Save changes below to apply tab visibility immediately across all portals.
            </span>
            <button
              onClick={handleSave}
              disabled={isPending || unsavedDiffsCount === 0}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition cursor-pointer flex items-center gap-1.5 ${
                unsavedDiffsCount > 0
                  ? "bg-blue-600 hover:bg-blue-700 text-white"
                  : "bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed"
              }`}
            >
              {isPending ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Save Tab &amp; Role Changes ({unsavedDiffsCount} unsaved)
            </button>
          </div>
        </div>
      )}

      {managementSection === "modules" && (
      <>
      {/* ── Action Toolbar: Category Dropdown, Search & Batch Actions ── */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0">Module Category:</span>
            <div className="w-64">
              <CustomSelect
                size="sm"
                searchable={false}
                value={selectedCategory}
                onChange={(val) => setSelectedCategory(val as "ALL" | ModuleCategory)}
                options={CATEGORIES.map((cat) => {
                  const count =
                    cat.key === "ALL"
                      ? RESOURCES.length
                      : RESOURCES.filter((r) => r.category === cat.key).length;
                  return {
                    value: cat.key,
                    label: cat.label,
                    badge: String(count),
                    badgeTone: selectedCategory === cat.key ? "blue" : "zinc",
                  };
                })}
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setFilterCustomOnly(!filterCustomOnly)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border transition cursor-pointer ${
                filterCustomOnly
                  ? "bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700"
                  : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              {filterCustomOnly ? "Showing Custom Only" : "Filter Custom Overrides"}
            </button>
          </div>
        </div>

        {/* Search & Quick Batch Buttons */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search module name or description (e.g. stock, godown, invoices)..."
              className="w-full pl-9 pr-8 py-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 transition"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Quick Category Batch Buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mr-1">
              Quick Set:
            </span>
            <button
              onClick={() => handleBatchCategory("GRANT_READ")}
              className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
              title="Grant Read permission for all filtered modules"
            >
              Grant View
            </button>
            <button
              onClick={() => handleBatchCategory("GRANT_ALL")}
              className="px-2.5 py-1.5 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/50 transition cursor-pointer"
              title="Grant Full Access (Read, Create, Update, Delete) for all filtered modules"
            >
              Grant Full
            </button>
            <button
              onClick={() => handleBatchCategory("REVOKE_ALL")}
              className="px-2.5 py-1.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/50 transition cursor-pointer"
              title="Revoke all access for filtered modules"
            >
              Revoke All
            </button>
            <button
              onClick={() => handleBatchCategory("RESET_DEFAULTS")}
              className="px-2.5 py-1.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold transition cursor-pointer flex items-center gap-1"
              title="Reset all modules in this view to role defaults"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Reset Defaults
            </button>
          </div>
        </div>
      </div>

      {/* ── Main Permissions Grid Table ── */}
      <div className="bg-white dark:bg-[#0F172A] rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Mobile Vertical Cards (< 768px) */}
        <div className="block md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          {filteredResources.length === 0 ? (
            <div className="py-12 px-4 text-center text-slate-400 dark:text-slate-500 text-xs">
              <Filter className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <p className="font-semibold text-slate-600 dark:text-slate-300">No modules match your current filter</p>
            </div>
          ) : filteredResources.map((res) => {
            const Icon = res.icon || Boxes;
            const tabCfg = getPageTabConfig(res.key);
            const isTabDrawerOpen = Boolean(expandedTabRows[res.key]);
            const enabledTabCount = tabCfg
              ? tabCfg.tabs.filter((t) => currentScopeMatrix[res.key]?.[tabActionKey(t.key)] !== false).length
              : 0;
            return (
              <div
                key={`mob-rp-${res.key}`}
                onClick={() => tabCfg && setExpandedTabRows((p) => ({ ...p, [res.key]: !p[res.key] }))}
                className={`p-3.5 space-y-2.5 text-xs transition-colors ${
                  tabCfg ? "cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/40" : ""
                } ${isTabDrawerOpen ? "bg-indigo-50/30 dark:bg-indigo-950/20" : ""}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 text-slate-700 dark:text-slate-300">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{res.label}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{res.description}</p>
                    </div>
                  </div>
                  {tabCfg && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedTabRows((p) => ({ ...p, [res.key]: !p[res.key] }));
                      }}
                      className="px-2 py-1 rounded-md bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60 text-[10px] font-semibold shrink-0 flex items-center gap-1 cursor-pointer font-mono tabular-nums"
                    >
                      Tabs ({enabledTabCount}/{tabCfg.tabs.length})
                      {isTabDrawerOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {ACTIONS.map((act) => {
                    const isChecked = currentScopeMatrix[res.key]?.[act.key] || false;
                    return (
                      <label
                        key={act.key}
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center justify-between px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 cursor-pointer bg-white dark:bg-slate-900"
                      >
                        <span className="font-medium text-slate-700 dark:text-slate-300">{act.label}</span>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggle(activeRole, res.key, act.key)}
                          className="w-4 h-4 accent-blue-600"
                        />
                      </label>
                    );
                  })}
                </div>
                {tabCfg && isTabDrawerOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="p-2.5 rounded-md bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/60 space-y-2 cursor-default"
                  >
                    <div className="text-[11px] font-semibold text-indigo-900 dark:text-indigo-200">Manage Page Tabs:</div>
                    <div className="space-y-1.5">
                      {tabCfg.tabs.map((tab) => {
                        const actKey = tabActionKey(tab.key);
                        const isVisible = currentScopeMatrix[res.key]?.[actKey] !== false;
                        return (
                          <label key={tab.key} className="flex items-center justify-between px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-800/60 cursor-pointer">
                            <span className="font-medium text-slate-800 dark:text-slate-200">{tab.label}</span>
                            <input
                              type="checkbox"
                              checked={isVisible}
                              onChange={() => handleToggle(activeRole, res.key, actKey)}
                              className="w-4 h-4 accent-indigo-600"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-4 w-1/3">System Module Resource</th>
                {ACTIONS.map((act) => (
                  <th key={act.key} className="py-3.5 px-3 text-center w-36">
                    <div>{act.label}</div>
                    <span className="text-[9px] font-normal text-slate-400 dark:text-slate-500 normal-case hidden lg:block">
                      {act.desc}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filteredResources.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400 dark:text-slate-500">
                    <Filter className="w-8 h-8 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                    <p className="font-semibold text-slate-600 dark:text-slate-300">No modules match your current filter</p>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">Try resetting the search or category filter</p>
                  </td>
                </tr>
              ) : (
                filteredResources.map((res) => {
                  const Icon = res.icon || Boxes;
                  const effRole = targetScope === "USER" ? (activePersonObj?.customRoleId || activePersonObj?.role || "STAFF") : activeRole;
                  const roleMeta = allRoles.find((r) => r.key === effRole);
                  const baseTemplate = roleMeta?.baseRole || effRole;
                  const defaults = DEFAULT_PERMISSIONS_STATIC[baseTemplate] || {};
                  const allowedByDefault = defaults[res.key] || [];
                  const tabCfg = getPageTabConfig(res.key);
                  const isTabDrawerOpen = Boolean(expandedTabRows[res.key]);
                  const enabledTabCount = tabCfg
                    ? tabCfg.tabs.filter((t) => currentScopeMatrix[res.key]?.[tabActionKey(t.key)] !== false).length
                    : 0;

                  const hasRowOverride = getAllActionsForResource(res.key).some((actKey) => {
                    const isChecked = currentScopeMatrix[res.key]?.[actKey] ?? (actKey.startsWith("tab:") ? true : false);
                    const defAllowed = actKey.startsWith("tab:") ? true : allowedByDefault.includes(actKey);
                    return isChecked !== defAllowed;
                  });

                  return (
                    <Fragment key={res.key}>
                    <tr
                      onClick={() => tabCfg && setExpandedTabRows((p) => ({ ...p, [res.key]: !p[res.key] }))}
                      className={`transition-colors ${
                        tabCfg ? "cursor-pointer" : ""
                      } ${
                        isTabDrawerOpen
                          ? "bg-indigo-50/40 dark:bg-indigo-950/20"
                          : hasRowOverride
                          ? "bg-amber-50/30 dark:bg-amber-950/15 hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                          : "hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                      }`}
                    >
                      {/* Module Info */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-start gap-3">
                          <div className="w-8 h-8 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 mt-0.5 text-slate-700 dark:text-slate-300">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">{res.label}</span>
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                {res.category}
                              </span>
                              {hasRowOverride && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                                  <Sparkles className="w-2.5 h-2.5" /> Customized
                                </span>
                              )}
                              {tabCfg && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setExpandedTabRows((p) => ({ ...p, [res.key]: !p[res.key] }));
                                  }}
                                  className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md border transition cursor-pointer font-mono tabular-nums ${
                                    isTabDrawerOpen
                                      ? "bg-indigo-600 text-white border-indigo-700"
                                      : enabledTabCount < tabCfg.tabs.length
                                      ? "bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700 hover:bg-amber-100"
                                      : "bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/60 hover:bg-indigo-100"
                                  }`}
                                >
                                  <Layers className="w-3 h-3" />
                                  Tabs ({enabledTabCount}/{tabCfg.tabs.length})
                                  {isTabDrawerOpen ? (
                                    <ChevronDown className="w-3 h-3" />
                                  ) : (
                                    <ChevronRight className="w-3 h-3" />
                                  )}
                                </button>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 max-w-xl">
                              {res.description}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* 4 Action Switches */}
                      {ACTIONS.map((act) => {
                        const isChecked = currentScopeMatrix[res.key]?.[act.key] || false;
                        const wasAllowedByDefault = allowedByDefault.includes(act.key);
                        const isActionCustomized = isChecked !== wasAllowedByDefault;

                        return (
                          <td key={act.key} className="py-3 px-3 text-center align-middle">
                            <label
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex flex-col items-center justify-center cursor-pointer select-none group"
                            >
                              <input
                                type="checkbox"
                                className="sr-only"
                                checked={isChecked}
                                onChange={() => handleToggle(activeRole, res.key, act.key)}
                              />
                              <div
                                className={`w-10 h-5.5 rounded-full relative transition-all duration-200 flex items-center ${
                                  isChecked
                                    ? isActionCustomized
                                      ? "bg-amber-600 ring-2 ring-amber-300 dark:ring-amber-700 ring-offset-1 dark:ring-offset-slate-900"
                                      : "bg-blue-600"
                                    : "bg-slate-200 dark:bg-slate-700"
                                }`}
                              >
                                <div
                                  className={`w-4 h-4 rounded-full bg-white shadow-xs absolute transition-all duration-200 ${
                                    isChecked ? "left-5.5" : "left-0.75"
                                  }`}
                                />
                              </div>
                              <span
                                className={`text-[10px] font-semibold mt-1 transition-colors ${
                                  isChecked
                                    ? isActionCustomized
                                      ? "text-amber-700 dark:text-amber-400"
                                      : "text-blue-600 dark:text-blue-400"
                                    : "text-slate-400 dark:text-slate-500"
                                }`}
                              >
                                {isChecked ? (isActionCustomized ? "Allowed (Custom)" : "Allowed") : "Blocked"}
                              </span>
                            </label>
                          </td>
                        );
                      })}
                    </tr>

                    {/* Expandable Inline Page Tab Management Drawer */}
                    {tabCfg && isTabDrawerOpen && (
                      <tr className="bg-indigo-50/40 dark:bg-indigo-950/20">
                        <td colSpan={5} className="px-6 py-4 border-t border-indigo-100 dark:border-indigo-800/60">
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-xs font-semibold text-indigo-950 dark:text-indigo-200">
                                <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                                Internal Tabs in &ldquo;{res.label}&rdquo; (<span className="font-mono tabular-nums">{enabledTabCount}/{tabCfg.tabs.length}</span> visible)
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleSetMultipleTabs(res.key, true)}
                                  className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-[11px] font-semibold cursor-pointer"
                                >
                                  Allow All Tabs
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSetMultipleTabs(res.key, false)}
                                  className="px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-[11px] font-semibold cursor-pointer"
                                >
                                  Hide All Tabs
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                              {tabCfg.tabs.map((tab) => {
                                const actKey = tabActionKey(tab.key);
                                const isVisible = currentScopeMatrix[res.key]?.[actKey] !== false;
                                return (
                                  <label
                                    key={tab.key}
                                    className={`px-3 py-2 rounded-md border flex items-center justify-between gap-2 cursor-pointer transition ${
                                      isVisible
                                        ? "bg-white dark:bg-slate-900 border-emerald-200 dark:border-emerald-800/60 text-slate-900 dark:text-slate-100"
                                        : "bg-slate-100/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400"
                                    }`}
                                  >
                                    <span className="text-[11px] font-semibold truncate">{tab.label}</span>
                                    <input
                                      type="checkbox"
                                      checked={isVisible}
                                      onChange={() => handleToggle(activeRole, res.key, actKey)}
                                      className="w-3.5 h-3.5 accent-emerald-600 shrink-0 cursor-pointer"
                                    />
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Bar */}
        <div className="p-4 bg-slate-50 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
              <span>Default Role Permission</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-600 ring-2 ring-amber-300 dark:ring-amber-700" />
              <span>Agency Custom Override</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={loadPermissions}
              disabled={isPending}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md transition cursor-pointer flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Reload Policy
            </button>
            <button
              onClick={handleSave}
              disabled={isPending || unsavedDiffsCount === 0}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition cursor-pointer flex items-center gap-1.5 ${
                unsavedDiffsCount > 0
                  ? "bg-blue-600 hover:bg-blue-700 text-white"
                  : "bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed"
              }`}
            >
              {isPending ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Save All Permissions ({unsavedDiffsCount} unsaved)
            </button>
          </div>
        </div>
      </div>
      </>
      )}

      {/* ── Status Notification Alert ── */}
      {message && (
        <div
          className={`p-4 rounded-lg flex items-center gap-3 text-xs font-semibold animate-fade-in ${
            message.type === "success"
              ? "bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200"
              : "bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-rose-900 dark:text-rose-200"
          }`}
        >
          {message.type === "success" ? (
            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* ── PREVIEW FEATURE MODAL ── */}
      {previewModalOpen && (
        <Modal
          isOpen={true}
          onClose={() => setPreviewModalOpen(false)}
          title={`Live Access Preview — ${targetScope === "USER" ? activePersonObj?.name : activeRoleObj?.label}`}
        >
          <div className="space-y-5 text-sm max-h-[80vh] overflow-y-auto pr-1">
            {/* Header info */}
            <div className="bg-slate-50 dark:bg-slate-900/70 p-4 rounded-lg border border-slate-200 dark:border-slate-800 border-t-2" style={{ borderTopColor: "#2563EB" }}>
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                  Staff Experience Simulator (Modules + Internal Tabs)
                </h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                This preview mirrors what <strong>{targetScope === "USER" ? activePersonObj?.name : activeRoleObj?.label}</strong> will see across navigation and internal page tabs.
              </p>
            </div>

            {/* Quick Metrics */}
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-lg text-center">
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 uppercase">Visible Modules</span>
                <p className="text-xl font-bold font-mono tabular-nums text-emerald-900 dark:text-emerald-200 mt-0.5">
                  {activeRoleStats.fullAccessCount + activeRoleStats.readableCount}
                </p>
              </div>
              <div className="p-3 bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 rounded-lg text-center">
                <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 uppercase">Restricted (Hidden)</span>
                <p className="text-xl font-bold font-mono tabular-nums text-rose-900 dark:text-rose-200 mt-0.5">
                  {activeRoleStats.restrictedCount}
                </p>
              </div>
              <div className="p-3 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-lg text-center">
                <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 uppercase">Custom Overrides</span>
                <p className="text-xl font-bold font-mono tabular-nums text-amber-900 dark:text-amber-200 mt-0.5">
                  {activeRoleStats.totalCustomizedCount}
                </p>
              </div>
            </div>

            {/* Mock Sidebar View */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Simulated Sidebar &amp; Internal Page Tabs
                </span>
                <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                  Matches RESOURCE_TO_NAV
                </span>
              </div>

              <div className="bg-slate-900 text-white p-4 rounded-lg border border-slate-800 space-y-4">
                {/* Brand snippet */}
                <div className="flex items-center gap-2 pb-3 border-b border-slate-800">
                  <div className="w-7 h-7 rounded-md bg-blue-600 flex items-center justify-center font-bold text-xs text-white">
                    GA
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-white">GasAgency Portal</p>
                    <p className="text-[10px] text-slate-400">
                      Viewing as {targetScope === "USER" ? activePersonObj?.name : activeRoleObj?.label}
                    </p>
                  </div>
                </div>

                {/* Navigation items grouped by category */}
                <div className="space-y-3">
                  {CATEGORIES.filter((c) => c.key !== "ALL").map((cat) => {
                    const catKey = cat.key as ModuleCategory;
                    const catResources = RESOURCES.filter((r) => r.category === catKey);

                    // Find which ones have read permission
                    const allowedInCat = catResources.filter(
                      (r) => currentScopeMatrix[r.key]?.["read"]
                    );

                    if (allowedInCat.length === 0) return null;

                    return (
                      <div key={cat.key} className="space-y-1">
                        <span className="text-[10px] uppercase font-semibold text-slate-400 tracking-wider px-2">
                          {cat.label}
                        </span>
                        <div className="space-y-1">
                          {allowedInCat.map((res) => {
                            const Icon = res.icon || Boxes;
                            const canCreate = currentScopeMatrix[res.key]?.["create"];
                            const canUpdate = currentScopeMatrix[res.key]?.["update"];
                            const canDelete = currentScopeMatrix[res.key]?.["delete"];
                            const tabCfg = getPageTabConfig(res.key);

                            return (
                              <div
                                key={res.key}
                                className="px-2.5 py-1.5 rounded-md bg-white/5 hover:bg-white/10 text-xs transition space-y-1"
                              >
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-2">
                                    <Icon className="w-3.5 h-3.5 text-slate-400" />
                                    <span className="font-medium text-slate-200">{res.label}</span>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    {canCreate && (
                                      <span className="text-[9px] px-1 rounded bg-blue-500/20 text-blue-300 font-mono">
                                        +New
                                      </span>
                                    )}
                                    {canUpdate && (
                                      <span className="text-[9px] px-1 rounded bg-emerald-500/20 text-emerald-300 font-mono">
                                        Edit
                                      </span>
                                    )}
                                    {canDelete && (
                                      <span className="text-[9px] px-1 rounded bg-rose-500/20 text-rose-300 font-mono">
                                        Del
                                      </span>
                                    )}
                                  </div>
                                </div>
                                {tabCfg && (
                                  <div className="flex flex-wrap gap-1 pl-5">
                                    {tabCfg.tabs.map((t) => {
                                      const on = currentScopeMatrix[res.key]?.[tabActionKey(t.key)] !== false;
                                      return (
                                        <span
                                          key={t.key}
                                          className={`text-[9px] px-1.5 py-0.5 rounded ${
                                            on
                                              ? "bg-emerald-500/20 text-emerald-300"
                                              : "bg-rose-500/20 text-rose-300 line-through"
                                          }`}
                                        >
                                          {t.label}
                                        </span>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Restricted modules summary */}
            {activeRoleStats.restrictedCount > 0 && (
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400 block mb-2">
                  Hidden / Restricted Modules ({activeRoleStats.restrictedCount})
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {RESOURCES.filter((r) => !currentScopeMatrix[r.key]?.["read"]).map((r) => (
                    <span
                      key={r.key}
                      className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-md bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60"
                    >
                      <Lock className="w-3 h-3 text-rose-500 dark:text-rose-400" />
                      {r.label}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                onClick={() => setPreviewModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-slate-200 text-white dark:text-slate-900 rounded-md transition cursor-pointer"
              >
                Close Preview
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
