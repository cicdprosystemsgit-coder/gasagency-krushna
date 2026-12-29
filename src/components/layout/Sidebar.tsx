"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import {
  LayoutDashboard, Package, Warehouse, ShoppingCart, BookOpen,
  Receipt, Wallet, Users, ClipboardCheck, FileText, Truck,
  BarChart3, PanelLeftClose, PanelLeft, Flame, Boxes, CreditCard,
  Banknote, CalendarDays, Car, TrendingUp, Clock, FolderOpen, MessageSquarePlus,
  ShieldCheck, Building2, KeyRound, FileDown, Palette, BadgeDollarSign, PieChart,
  Activity, ArrowRightLeft, Percent, X, User, Calculator, FileSpreadsheet, ListChecks, QrCode,
} from "lucide-react";


interface SidebarProps {
  role: string;
  userName: string;
  collapsed: boolean;
  onToggle: () => void;
  enabledFeatures?: string[];
  agencyName?: string | null;
  logoBase64?: string | null;
  customRoleName?: string | null;
  customRolePermissions?: { resource: string; action: string; isAllowed: boolean }[];
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ReactNode;
  featureKey?: string; // if set, hidden when not in enabledFeatures (unless enabledFeatures is empty)
}

interface NavSection {
  label?: string;
  items: NavItem[];
}

const RESOURCE_TO_NAV: Record<string, { section: string; label: string; href: string; icon: React.ReactNode }> = {
  // Operations
  stock:            { section: "Operations",  label: "Stock Register",      href: "/stock",               icon: <ClipboardCheck className="w-4 h-4" /> },
  dailySheet:       { section: "Operations",  label: "Daily Sheet",         href: "/daily-sheet",         icon: <Calculator className="w-4 h-4" /> },
  monthlyRecords:   { section: "Operations",  label: "Monthly Records",     href: "/monthly-records",     icon: <FileSpreadsheet className="w-4 h-4" /> },
  inventory:        { section: "Operations",  label: "Office Stock",        href: "/inventory",           icon: <Boxes className="w-4 h-4" /> },
  godown:           { section: "Operations",  label: "Godown & Fleet",      href: "/godown",              icon: <Warehouse className="w-4 h-4" /> },
  godownDayEnd:     { section: "Operations",  label: "Godown Day End",      href: "/day-end",             icon: <ShieldCheck className="w-4 h-4" /> },
  deliveryRequests: { section: "Operations",  label: "Vehicle Loading",     href: "/delivery-requests",   icon: <Truck className="w-4 h-4" /> },
  deliveryCount:    { section: "Operations",  label: "Daily Count Request", href: "/delivery-count",      icon: <ClipboardCheck className="w-4 h-4" /> },
  vehicles:         { section: "Operations",  label: "Vehicle Management",  href: "/vehicle-management",  icon: <Car className="w-4 h-4" /> },
  deliveries:       { section: "Operations",  label: "Cylinder Deliveries", href: "/deliveries",          icon: <Truck className="w-4 h-4" /> },
  myDeliveries:     { section: "Operations",  label: "My Deliveries",       href: "/my-deliveries",       icon: <Truck className="w-4 h-4" /> },
  deliveryPlan:     { section: "Operations",  label: "Delivery Plan",       href: "/delivery-plan",       icon: <Truck className="w-4 h-4" /> },
  deliveryLedger:   { section: "Operations",  label: "Delivery Ledger",     href: "/delivery-ledger",     icon: <BookOpen className="w-4 h-4" /> },
  monthlyReport:    { section: "Operations",  label: "Monthly Report",      href: "/monthly-report",      icon: <BarChart3 className="w-4 h-4" /> },

  // Accounts
  customers:        { section: "Accounts",    label: "Customer Management", href: "/customer-management", icon: <Users className="w-4 h-4" /> },
  transactions:     { section: "Accounts",    label: "Office Transactions", href: "/office-transactions", icon: <Receipt className="w-4 h-4" /> },
  commercialSales:  { section: "Accounts",    label: "Commercial Sales",    href: "/commercial-sales",    icon: <ShoppingCart className="w-4 h-4" /> },
  creditLedger:     { section: "Accounts",    label: "Credit Ledger",       href: "/credit-ledger",       icon: <CreditCard className="w-4 h-4" /> },
  regulators:       { section: "Accounts",    label: "Regulator Ledger",    href: "/regulators",          icon: <ShieldCheck className="w-4 h-4" /> },
  gstInvoices:      { section: "Accounts",    label: "GST Invoicing",       href: "/gst-invoicing",       icon: <FileText className="w-4 h-4" /> },

  // Finance
  accounts:            { section: "Finance",     label: "Finance Dashboard",      href: "/accounts/dashboard",      icon: <LayoutDashboard className="w-4 h-4" /> },
  personalAccounts:    { section: "Finance",     label: "Personal Accounts",      href: "/accounts",                icon: <Wallet className="w-4 h-4" /> },
  agencyAccount:       { section: "Finance",     label: "Agency Accounts",        href: "/accounts/agency-account", icon: <Activity className="w-4 h-4" /> },
  fundTransfer:        { section: "Finance",     label: "Fund Transfer",          href: "/accounts/transfer",       icon: <ArrowRightLeft className="w-4 h-4" /> },
  taxSummary:          { section: "Finance",     label: "Tax & ITR Summary",      href: "/accounts/tax-summary",    icon: <Percent className="w-4 h-4" /> },
  cashierVerification: { section: "Finance",     label: "Cash & Payment Verify",  href: "/verification",            icon: <ShieldCheck className="w-4 h-4" /> },
  salaries:            { section: "Finance",     label: "Salaries & Drawings",    href: "/salaries",                icon: <Wallet className="w-4 h-4" /> },
  mySalary:          { section: "Finance",     label: "My Salary",           href: "/my-salary",           icon: <Banknote className="w-4 h-4" /> },
  expenses:          { section: "Finance",     label: "Expenses & Vehicles", href: "/expenses",            icon: <BarChart3 className="w-4 h-4" /> },
  myExpenses:        { section: "Finance",     label: "My Expenses",         href: "/expenses",            icon: <Receipt className="w-4 h-4" /> },
  expenseCategories: { section: "Finance",     label: "Expense Categories",  href: "/expense-categories",  icon: <FolderOpen className="w-4 h-4" /> },
  companyPayments:   { section: "Finance",     label: "Company Payments",    href: "/company-payments",    icon: <Building2 className="w-4 h-4" /> },
  assets:            { section: "Finance",     label: "Assets Management",   href: "/assets",              icon: <PieChart className="w-4 h-4" /> },
  dailyClosings:     { section: "Finance",     label: "Daily Closing",       href: "/daily-closing",       icon: <ClipboardCheck className="w-4 h-4" /> },
  cylinderClosings:  { section: "Operations",  label: "Cylinder Closing",    href: "/cylinder-closing",    icon: <Package className="w-4 h-4" /> },

  // People
  staff:            { section: "People",      label: "Staff Management",    href: "/staff-management",    icon: <Users className="w-4 h-4" /> },
  attendance:       { section: "People",      label: "Attendance",          href: "/attendance",          icon: <Clock className="w-4 h-4" /> },
  myAttendance:     { section: "People",      label: "My Attendance",       href: "/my-attendance",       icon: <Clock className="w-4 h-4" /> },
  leaves:           { section: "People",      label: "Leave Management",    href: "/leave-management",    icon: <CalendarDays className="w-4 h-4" /> },
  approvals:        { section: "People",      label: "Approvals",           href: "/approvals",           icon: <BookOpen className="w-4 h-4" /> },

  // Intelligence
  analytics:        { section: "Intelligence",label: "Analytics",           href: "/analytics",           icon: <TrendingUp className="w-4 h-4" /> },
  export:           { section: "Intelligence",label: "Data Export",         href: "/export",              icon: <FileDown className="w-4 h-4" /> },
  paymentReceipts:  { section: "Intelligence",label: "Payment Receipts",    href: "/payment-receipts",    icon: <Receipt className="w-4 h-4" /> },
  documents:        { section: "Intelligence",label: "Documents",           href: "/documents",           icon: <FolderOpen className="w-4 h-4" /> },
  complaints:       { section: "Intelligence",label: "Complaints",          href: "/complaints",          icon: <MessageSquarePlus className="w-4 h-4" /> },

  // Enterprise
  branches:         { section: "Enterprise",  label: "Branches",            href: "/branches",            icon: <Building2 className="w-4 h-4" /> },
  billing:          { section: "Enterprise",  label: "Billing",             href: "/billing",             icon: <BadgeDollarSign className="w-4 h-4" /> },
  branding:         { section: "Enterprise",  label: "Branding Config",     href: "/settings",            icon: <Palette className="w-4 h-4" /> },
  accessManagement: { section: "Enterprise",  label: "Access & Security",   href: "/security?tab=rbac",   icon: <ShieldCheck className="w-4 h-4" /> },
  apiKeys:          { section: "Enterprise",  label: "API Gateway",         href: "/api-keys",            icon: <KeyRound className="w-4 h-4" /> },
  apiDocs:          { section: "Enterprise",  label: "API Documentation",   href: "/api-docs",            icon: <FileText className="w-4 h-4" /> },
  security:         { section: "Enterprise",  label: "Security / 2FA",      href: "/security",            icon: <ShieldCheck className="w-4 h-4" /> },
};

function getCustomRoleNavSections(
  permissions: { resource: string; action: string; isAllowed: boolean }[],
  base: string,
  role: string
): NavSection[] {
  // Filter resources that have at least read allowed
  const allowedResources = new Set(
    permissions
      .filter((p) => p.action === "read" && p.isAllowed)
      .map((p) => p.resource)
  );

  const dashboard = { label: "Dashboard", href: base, icon: <LayoutDashboard className="w-4 h-4" /> };
  const sections: NavSection[] = [{ items: [dashboard] }];
  const seenHrefs = new Set<string>([base]);

  // Group by section
  const sectionGroups: Record<string, NavItem[]> = {};

  for (const resource of Array.from(allowedResources)) {
    const navItem =
      role === "CASHIER" && resource === "dailyClosings"
        ? { section: "Cashier Desk", label: "Cash & Payment Verify", href: "/verification", icon: <ShieldCheck className="w-4 h-4" /> }
        : RESOURCE_TO_NAV[resource];
    if (navItem) {
      const fullHref = `${base}${navItem.href}`;
      if (seenHrefs.has(fullHref)) continue;
      seenHrefs.add(fullHref);

      if (!sectionGroups[navItem.section]) {
        sectionGroups[navItem.section] = [];
      }
      sectionGroups[navItem.section].push({
        label: navItem.label,
        href: fullHref,
        icon: navItem.icon,
      });
    }
  }

  // Add the grouped sections
  const SECTION_ORDER = ["Cashier Desk", "Operations", "Accounts", "Finance", "People", "Intelligence", "Enterprise"];
  for (const sectName of SECTION_ORDER) {
    const items = sectionGroups[sectName];
    if (items && items.length > 0) {
      sections.push({
        label: sectName,
        items,
      });
    }
  }

  // Always append personal account section (skipping any href already rendered)
  const myAccountItems = [
    { label: "My Profile", href: `${base}/profile`, icon: <User className="w-4 h-4" /> },
    { label: "My Salary", href: `${base}/my-salary`, icon: <Banknote className="w-4 h-4" /> },
  ].filter((item) => {
    if (seenHrefs.has(item.href)) return false;
    seenHrefs.add(item.href);
    return true;
  });

  if (myAccountItems.length > 0) {
    sections.push({
      label: "My Account",
      items: myAccountItems,
    });
  }

  return sections;
}

function getNavSections(
  role: string,
  base: string,
  customRolePermissions?: { resource: string; action: string; isAllowed: boolean }[]
): NavSection[] {
  const dashboard = { label: "Dashboard", href: base, icon: <LayoutDashboard className="w-4 h-4" /> };

  if (customRolePermissions && customRolePermissions.length > 0) {
    return getCustomRoleNavSections(customRolePermissions, base, role);
  }

  if (role === "ADMIN" || role === "MANAGER") {
    const adminOnlySections = role === "ADMIN" ? [
      {
        label: "Personal Finance",
        items: [
          { label: "Finance Dashboard", href: `${base}/accounts/dashboard`,      icon: <LayoutDashboard className="w-4 h-4" />, featureKey: "finance_dashboard" },
          { label: "Personal Accounts", href: `${base}/accounts`,                icon: <Wallet className="w-4 h-4" />,         featureKey: "personal_accounts" },
          { label: "Agency Accounts",   href: `${base}/accounts/agency-account`, icon: <Activity className="w-4 h-4" />,       featureKey: "agency_account"    },
          { label: "Fund Transfer",      href: `${base}/accounts/transfer`,       icon: <ArrowRightLeft className="w-4 h-4" />, featureKey: "fund_transfer"     },
          { label: "Tax & ITR Summary",  href: `${base}/accounts/tax-summary`,    icon: <Percent className="w-4 h-4" />,        featureKey: "tax_itr_summary"   },
          { label: "Priority Checklist", href: `${base}/accounts/checklist`,      icon: <ListChecks className="w-4 h-4" />,     featureKey: "personal_accounts" },
        ]
      }
    ] : [];

    return [
      { items: [dashboard] },
      ...adminOnlySections,
      {
        label: "Operations",
        items: [
          { label: "Daily Sheet",       href: `${base}/daily-sheet`,        icon: <Calculator className="w-4 h-4" />,     featureKey: "stock"              },
          { label: "Monthly Records",   href: `${base}/monthly-records`,    icon: <FileSpreadsheet className="w-4 h-4" />, featureKey: "stock"              },
          { label: "Stock Register",    href: `${base}/stock`,              icon: <ClipboardCheck className="w-4 h-4" />, featureKey: "stock"              },
          { label: "Inventory",         href: `${base}/inventory`,          icon: <Boxes className="w-4 h-4" />,       featureKey: "inventory"          },
          { label: "Godown",            href: `${base}/godown`,             icon: <Warehouse className="w-4 h-4" />,   featureKey: "godown"             },
          { label: "Vehicle Loading",   href: `${base}/delivery-requests`, icon: <Truck className="w-4 h-4" />,       featureKey: "godown"             },
          { label: "Cylinder Closing",  href: `${base}/cylinder-closing`,  icon: <Package className="w-4 h-4" />                                     },
          { label: "Vehicle Management",href: `${base}/vehicle-management`, icon: <Car className="w-4 h-4" />,        featureKey: "vehicle_management" },
          { label: "Delivery Plan",     href: `${base}/delivery-plan`,      icon: <Truck className="w-4 h-4" />,      featureKey: "delivery_plan"      },
        ],
      },
      {
        label: "Accounts",
        items: [
          { label: "Customer Management", href: `${base}/customer-management`, icon: <Users className="w-4 h-4" />,       featureKey: "customer_management" },
          { label: "Office Transactions", href: `${base}/office-transactions`, icon: <Receipt className="w-4 h-4" />,     featureKey: "office_transactions" },
          { label: "Commercial Sales",    href: `${base}/commercial-sales`,    icon: <ShoppingCart className="w-4 h-4" />,featureKey: "commercial_sales"    },
          { label: "Credit Ledger",       href: `${base}/credit-ledger`,       icon: <CreditCard className="w-4 h-4" />, featureKey: "credit_ledger"       },
          { label: "Regulator Ledger",    href: `${base}/regulators`,          icon: <ShieldCheck className="w-4 h-4" />, featureKey: "regulator_ledger"    },
          { label: "GST Invoicing",       href: `${base}/gst-invoicing`,       icon: <FileText className="w-4 h-4" />,   featureKey: "gst_invoicing"       },
        ],
      },
      {
        label: "Finance",
        items: [
          { label: "Salaries & Drawings", href: `${base}/salaries`,           icon: <Wallet className="w-4 h-4" />,      featureKey: "salaries"           },
          { label: "My Salary",           href: `${base}/my-salary`,          icon: <Banknote className="w-4 h-4" /> },
          { label: "Expenses & Vehicles", href: `${base}/expenses`,           icon: <BarChart3 className="w-4 h-4" />,   featureKey: "expenses"           },
          { label: "Company Payments",    href: `${base}/company-payments`,   icon: <Building2 className="w-4 h-4" />,   featureKey: "company_payments"   },
          { label: "Assets Management",   href: `${base}/assets`,             icon: <PieChart className="w-4 h-4" />,    featureKey: "assets_management"  },
          { label: "Daily Closing",       href: `${base}/daily-closing`,      icon: <ClipboardCheck className="w-4 h-4" />, featureKey: "daily_closing"  },
        ],
      },
      {
        label: "People",
        items: [
          ...(role === "ADMIN" ? [{ label: "Staff Management", href: `${base}/staff-management`, icon: <Users className="w-4 h-4" />, featureKey: "staff_management" }] : []),
          { label: "Approvals",       href: `${base}/approvals`,       icon: <BookOpen className="w-4 h-4" />,    featureKey: "approvals"       },
          { label: "Leave Management",href: `${base}/leave-management`,icon: <CalendarDays className="w-4 h-4" />,featureKey: "leave_management"},
          { label: "Attendance",      href: `${base}/attendance`,      icon: <Clock className="w-4 h-4" />,       featureKey: "attendance"      },
        ],
      },
      {
        label: "Intelligence",
        items: [
          { label: "Analytics",        href: `${base}/analytics`,        icon: <TrendingUp className="w-4 h-4" />,     featureKey: "analytics"        },
          { label: "Payment Receipts", href: `${base}/payment-receipts`, icon: <Receipt className="w-4 h-4" />,       featureKey: "payment_receipts" },
          { label: "UPI Collections",  href: `${base}/upi-collections`,  icon: <QrCode className="w-4 h-4" />,        featureKey: "payment_receipts" },
          { label: "Documents",        href: `${base}/documents`,        icon: <FolderOpen className="w-4 h-4" />,    featureKey: "documents"        },
          { label: "Complaints",       href: `${base}/complaints`,       icon: <MessageSquarePlus className="w-4 h-4" />, featureKey: "complaints"  },
          { label: "Data Export",      href: `${base}/export`,           icon: <FileDown className="w-4 h-4" />,      featureKey: "export"           },
        ],
      },
      {
        label: "Enterprise",
        items: [
          { label: "Branches", href: `${base}/branches`, icon: <Building2 className="w-4 h-4" />, featureKey: "branches" },
          ...(role === "ADMIN" ? [
            { label: "Billing",           href: `${base}/billing`,       icon: <BadgeDollarSign className="w-4 h-4" />, featureKey: "billing" },
            { label: "API Gateway",       href: `${base}/api-keys`,      icon: <KeyRound className="w-4 h-4" />,     featureKey: "api_gateway" },
            { label: "Access & Security", href: `${base}/security`,      icon: <ShieldCheck className="w-4 h-4" />, featureKey: "security"    },
            { label: "Branding Config",   href: `${base}/settings`,      icon: <Palette className="w-4 h-4" />,     featureKey: "branding"    },
            { label: "My Profile",        href: `${base}/profile`,       icon: <User className="w-4 h-4" /> },
          ] : [
            { label: "2-Step Verification", href: `${base}/security`, icon: <ShieldCheck className="w-4 h-4" /> },
            { label: "My Profile",          href: `${base}/profile`,  icon: <User className="w-4 h-4" /> },
          ]),
        ],
      },
    ];
  }

  if (role === "GODOWN_KEEPER") {
    return [
      { items: [dashboard] },
      {
        label: "Operations",
        items: [
          { label: "Daily Sheet",       href: `${base}/daily-sheet`,        icon: <Calculator className="w-4 h-4" />, featureKey: "stock"  },
          { label: "Monthly Records",   href: `${base}/monthly-records`,    icon: <FileSpreadsheet className="w-4 h-4" />, featureKey: "stock"  },
          { label: "Stock Register",    href: `${base}/stock`,             icon: <ClipboardCheck className="w-4 h-4" />, featureKey: "stock"  },
          { label: "Godown & Fleet",    href: `${base}/godown`,            icon: <Warehouse className="w-4 h-4" />, featureKey: "godown"     },
          { label: "Godown Day End",    href: `${base}/day-end`,           icon: <ShieldCheck className="w-4 h-4" />, featureKey: "godown"   },
          { label: "Vehicle Loading",   href: `${base}/delivery-requests`, icon: <Truck className="w-4 h-4" />                                },
          { label: "Cylinder Closing",  href: `${base}/cylinder-closing`,  icon: <Package className="w-4 h-4" />                              },
          { label: "Inventory",         href: `${base}/inventory`,         icon: <Boxes className="w-4 h-4" />,     featureKey: "inventory"  },
        ],
      },
      {
        label: "My Account",
        items: [
          { label: "My Profile",          href: `${base}/profile`,         icon: <User className="w-4 h-4" />        },
          { label: "2-Step Verification", href: `${base}/security`,       icon: <ShieldCheck className="w-4 h-4" /> },
          { label: "My Expenses",     href: `${base}/expenses`,        icon: <Receipt className="w-4 h-4" />    },
          { label: "My Salary",       href: `${base}/my-salary`,       icon: <Banknote className="w-4 h-4" />    },
          { label: "My Attendance",   href: `${base}/my-attendance`,   icon: <Clock className="w-4 h-4" />       },
          { label: "Leave Management",href: `${base}/leave-management`, icon: <CalendarDays className="w-4 h-4" />, featureKey: "leave_management" },
        ],
      },
    ];
  }

  if (role === "CASHIER") {
    return [
      { items: [dashboard] },
      {
        label: "Cashier Desk",
        items: [
          { label: "Cash & Payment Verify", href: `${base}/verification`,        icon: <ShieldCheck className="w-4 h-4" /> },
          { label: "Office Transactions",   href: `${base}/office-transactions`, icon: <Receipt className="w-4 h-4" />,    featureKey: "office_transactions" },
          { label: "Payment Receipts",      href: `${base}/payment-receipts`,    icon: <Banknote className="w-4 h-4" />,   featureKey: "payment_receipts" },
          { label: "UPI Collections",       href: "/admin/upi-collections",      icon: <QrCode className="w-4 h-4" />,     featureKey: "payment_receipts" },
          { label: "Credit Ledger",         href: `${base}/credit-ledger`,       icon: <CreditCard className="w-4 h-4" />, featureKey: "credit_ledger" },
          { label: "Daily Sheet",           href: `${base}/daily-sheet`,         icon: <Calculator className="w-4 h-4" />, featureKey: "stock" },
        ],
      },
      {
        label: "My Account",
        items: [
          { label: "My Profile",          href: `${base}/profile`,          icon: <User className="w-4 h-4" />        },
          { label: "2-Step Verification", href: `${base}/security`,         icon: <ShieldCheck className="w-4 h-4" /> },
          { label: "My Expenses",         href: `${base}/expenses`,         icon: <Receipt className="w-4 h-4" />     },
          { label: "My Salary",           href: `${base}/my-salary`,        icon: <Banknote className="w-4 h-4" />    },
          { label: "My Attendance",       href: `${base}/my-attendance`,    icon: <Clock className="w-4 h-4" />       },
          { label: "Leave Management",    href: `${base}/leave-management`, icon: <CalendarDays className="w-4 h-4" />, featureKey: "leave_management" },
        ],
      },
    ];
  }

  if (role === "STAFF") {
    return [
      { items: [dashboard] },
      {
        label: "Operations",
        items: [
          { label: "Daily Sheet",         href: `${base}/daily-sheet`,         icon: <Calculator className="w-4 h-4" />,     featureKey: "stock"              },
          { label: "Monthly Records",     href: `${base}/monthly-records`,     icon: <FileSpreadsheet className="w-4 h-4" />, featureKey: "stock"              },
          { label: "Stock Register",      href: `${base}/stock`,               icon: <ClipboardCheck className="w-4 h-4" />, featureKey: "stock"              },
          { label: "Office Stock",        href: `${base}/inventory`,           icon: <Boxes className="w-4 h-4" />,       featureKey: "inventory"           },
        ],
      },
      {
        label: "Accounts",
        items: [
          { label: "Customer Management", href: `${base}/customer-management`, icon: <Users className="w-4 h-4" />,        featureKey: "customer_management" },
          { label: "Office Transactions", href: `${base}/office-transactions`, icon: <Receipt className="w-4 h-4" />,      featureKey: "office_transactions" },
          { label: "Commercial Sales",    href: `${base}/commercial-sales`,    icon: <ShoppingCart className="w-4 h-4" />, featureKey: "commercial_sales"    },
          { label: "Credit Ledger",       href: `${base}/credit-ledger`,       icon: <CreditCard className="w-4 h-4" />,  featureKey: "credit_ledger"       },
          { label: "Regulator Ledger",    href: `${base}/regulators`,          icon: <ShieldCheck className="w-4 h-4" />,  featureKey: "regulator_ledger"    },
          { label: "GST Invoicing",       href: `${base}/gst-invoicing`,       icon: <FileText className="w-4 h-4" />,    featureKey: "gst_invoicing"       },
        ],
      },
      {
        label: "My Account",
        items: [
          { label: "My Profile",          href: `${base}/profile`,         icon: <User className="w-4 h-4" />        },
          { label: "2-Step Verification", href: `${base}/security`,       icon: <ShieldCheck className="w-4 h-4" /> },
          { label: "My Expenses",      href: `${base}/expenses`,        icon: <Receipt className="w-4 h-4" />   },
          { label: "My Salary",        href: `${base}/my-salary`,        icon: <Banknote className="w-4 h-4" />  },
          { label: "My Attendance",    href: `${base}/my-attendance`,    icon: <Clock className="w-4 h-4" />     },
          { label: "Leave Management", href: `${base}/leave-management`, icon: <CalendarDays className="w-4 h-4" />, featureKey: "leave_management" },
          { label: "Payment Receipts", href: `${base}/payment-receipts`, icon: <Receipt className="w-4 h-4" />,     featureKey: "payment_receipts" },
        ],
      },
    ];
  }

  if (role === "DELIVERY_BOY") {
    return [
      { items: [dashboard] },
      {
        label: "Deliveries",
        items: [
          { label: "My Deliveries",       href: `${base}/my-deliveries`,   icon: <Truck className="w-4 h-4" />          },
          { label: "UPI QR Collect",      href: `${base}/upi-collect`,     icon: <QrCode className="w-4 h-4" />         },
          { label: "Daily Count Request", href: `${base}/delivery-count`,  icon: <ClipboardCheck className="w-4 h-4" /> },
          { label: "Monthly Report",      href: `${base}/monthly-report`,  icon: <BarChart3 className="w-4 h-4" />       },
          { label: "Delivery Ledger",     href: `${base}/delivery-ledger`,  icon: <Package className="w-4 h-4" />, featureKey: "delivery_ledger" },
          { label: "Cylinder Closing",    href: `${base}/cylinder-closing`, icon: <Package className="w-4 h-4" /> },
          { label: "Daily Closing",       href: `${base}/daily-closing`,    icon: <Activity className="w-4 h-4" />       },
          { label: "Credit Ledger",       href: `${base}/credit-ledger`,   icon: <CreditCard className="w-4 h-4" />, featureKey: "credit_ledger" },
        ],
      },
      {
        label: "My Account",
        items: [
          { label: "My Profile",          href: `${base}/profile`,         icon: <User className="w-4 h-4" />        },
          { label: "2-Step Verification", href: `${base}/security`,       icon: <ShieldCheck className="w-4 h-4" /> },
          { label: "My Expenses",     href: `${base}/expenses`,        icon: <Receipt className="w-4 h-4" />    },
          { label: "My Salary",       href: `${base}/my-salary`,       icon: <Banknote className="w-4 h-4" />    },
          { label: "My Attendance",   href: `${base}/my-attendance`,   icon: <Clock className="w-4 h-4" />       },
          { label: "Leave Management",href: `${base}/leave-management`, icon: <CalendarDays className="w-4 h-4" />, featureKey: "leave_management" },
        ],
      },
    ];
  }


  return [{ items: [dashboard] }];
}

function filterSections(sections: NavSection[], enabledFeatures: string[]): NavSection[] {
  // Empty array = all features enabled (backward compat for old agencies)
  if (enabledFeatures.length === 0) return sections;
  return sections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        if (!item.featureKey) return true;
        // Support flexible fallback feature keys for Daily Sheet, Monthly Records, and Stock Register
        if (item.featureKey === "stock" || item.featureKey === "daily_sheet" || item.featureKey === "monthly_records") {
          return (
            enabledFeatures.includes("stock") ||
            enabledFeatures.includes("daily_sheet") ||
            enabledFeatures.includes("monthly_records") ||
            enabledFeatures.includes("inventory") ||
            enabledFeatures.includes("godown")
          );
        }
        return enabledFeatures.includes(item.featureKey);
      }),
    }))
    .filter((section) => section.items.length > 0);
}

function getBase(role: string) {
  const map: Record<string, string> = {
    ADMIN: "/admin", MANAGER: "/manager",
    GODOWN_KEEPER: "/godown-keeper", CASHIER: "/cashier", STAFF: "/staff", DELIVERY_BOY: "/delivery-boy",
  };
  return map[role] ?? "/";
}

const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Admin", MANAGER: "Manager",
  GODOWN_KEEPER: "Godown Keeper", CASHIER: "Cashier", STAFF: "Staff", DELIVERY_BOY: "Delivery Boy",
};

export function Sidebar({
  role,
  userName,
  collapsed,
  onToggle,
  enabledFeatures = [],
  agencyName,
  logoBase64,
  customRoleName,
  customRolePermissions = [],
  mobileOpen = false,
  onCloseMobile,
}: SidebarProps) {
  const pathname = usePathname();
  const base = getBase(role);
  const sections = filterSections(getNavSections(role, base, customRolePermissions), enabledFeatures);
  const t = useTranslations();

  // Pick only the single most-specific (longest) matching route so parent routes like
  // /admin/accounts do not stay highlighted alongside child routes like /admin/accounts/agency-account.
  const activeHref =
    sections
      .flatMap((section) => section.items.map((item) => item.href))
      .filter((href) => {
        const cleanHref = href.split("?")[0];
        if (pathname === cleanHref) return true;
        return cleanHref !== base && pathname.startsWith(`${cleanHref}/`);
      })
      .sort((a, b) => b.split("?")[0].length - a.split("?")[0].length)[0] ?? null;

  useEffect(() => {
    if (!mobileOpen || !onCloseMobile) return;
    const onBack = () => onCloseMobile();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobile();
    };
    window.addEventListener("gasagency:back", onBack);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("gasagency:back", onBack);
      window.removeEventListener("keydown", onKey);
    };
  }, [mobileOpen, onCloseMobile]);

  const getTranslationKey = (label: string): string => {
    const map: Record<string, string> = {
      "Dashboard": "dashboard",
      "Daily Sheet": "daily_sheet",
      "Monthly Records": "monthly_records",
      "Stock Register": "stock_register",
      "Inventory": "inventory",
      "Godown": "godown",
      "Godown & Fleet": "godown",
      "Vehicle Management": "vehicle_management",
      "Delivery Plan": "delivery_plan",
      "Customer Management": "customer_management",
      "Office Transactions": "office_transactions",
      "Commercial Sales": "commercial_sales",
      "Credit Ledger": "credit_ledger",
      "GST Invoicing": "gst_invoicing",
      "Salaries & Drawings": "salaries",
      "My Salary": "my_salary",
      "My Attendance": "my_attendance",
      "Expenses & Vehicles": "expenses",
      "Company Payments": "company_payments",
      "Assets Management": "assets_management",
      "Expense Categories": "expense_categories",
      "Daily Closing": "daily_closing",
      "Staff Management": "staff_management",
      "Approvals": "approvals",
      "Leave Management": "leave_management",
      "Attendance": "attendance",
      "Analytics": "analytics",
      "Payment Receipts": "payment_receipts",
      "Documents": "documents",
      "Complaints": "complaints",
      "Data Export": "export",
      "Branches": "branches",
      "Billing": "billing",
      "API Gateway": "api_gateway",
      "Security / 2FA": "security",
      "Branding Config": "settings",
      "My Deliveries": "my_deliveries",
      "Delivery Ledger": "delivery_ledger",
      "Office Stock": "inventory",
      "Operations": "operations",
      "Accounts": "accounts",
      "Finance": "finance",
      "People": "people",
      "Intelligence": "intelligence",
      "Enterprise": "enterprise",
      "Deliveries": "deliveries",
      "My Account": "myAccount",
      "Modules": "modules",
      "Personal Finance": "personal_finance",
      "Finance Dashboard": "finance_dashboard",
      "Personal Accounts": "personal_accounts",
      "Agency Account": "agency_account",
      "Agency Accounts": "agency_account",
      "Fund Transfer": "fund_transfer",
      "Tax & ITR Summary": "tax_itr_summary",
      "Priority Checklist": "priority_checklist",
      "Regulator Ledger": "regulator_ledger",
    };
    return map[label] || label;
  };

  return (
    <>
      {/* Mobile Off-Canvas Backdrop Overlay */}
      {mobileOpen && (
        <div
          data-mobile-drawer="open"
          data-back-close="true"
          onClick={onCloseMobile}
          className="md:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-xs transition-opacity animate-fade-in"
        />
      )}

      {/* Sidebar: Desktop Fixed + Mobile Off-Canvas Drawer */}
      <aside
        data-readonly="allow"
        data-mobile-drawer={mobileOpen ? "open" : "closed"}
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex flex-col transition-all duration-200",
          // Mobile state: slide drawer, Desktop state: static sidebar
          mobileOpen ? "flex w-[260px]" : "hidden md:flex"
        )}
        style={{
          width: mobileOpen ? 260 : (collapsed ? 52 : 220),
          background: "var(--color-sidebar)",
          borderRight: "1px solid var(--color-sidebar-border)",
        }}
      >
        {/* Logo Header */}
        <div
          className="flex items-center justify-between flex-shrink-0"
          style={{
            height: mobileOpen ? "calc(52px + var(--safe-area-top, 0px))" : 52,
            paddingTop: mobileOpen ? "var(--safe-area-top, 0px)" : undefined,
            paddingLeft: collapsed && !mobileOpen ? 14 : 16,
            paddingRight: collapsed && !mobileOpen ? 14 : 16,
            borderBottom: "1px solid var(--color-sidebar-border)",
          }}
        >
          <div className="flex items-center min-w-0">
            {logoBase64 ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoBase64}
                alt={agencyName ?? "GasAgency"}
                className="w-7 h-7 object-contain flex-shrink-0"
              />
            ) : (
              <div
                className="w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0"
                style={{ backgroundColor: "var(--color-primary)" }}
              >
                <Flame className="w-4 h-4 text-white" />
              </div>
            )}
            {(!collapsed || mobileOpen) && (
              <span className="ml-2.5 text-[14px] font-semibold text-zinc-900 dark:text-white tracking-tight truncate">
                {agencyName ?? "GasAgency"}
              </span>
            )}
          </div>

          {/* Close button for mobile drawer */}
          {mobileOpen && (
            <button
              onClick={onCloseMobile}
              type="button"
              aria-label="Close navigation menu"
              className="md:hidden flex items-center justify-center min-w-[40px] min-h-[40px] rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 touch-manipulation active:scale-95 transition-transform cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Nav */}
        <nav
          className="flex-1 overflow-y-auto sidebar-nav-scroll py-3"
          style={{ padding: collapsed && !mobileOpen ? "12px 6px" : "12px 8px" }}
        >
          {sections.map((section, si) => (
            <div key={si} className={si > 0 ? "mt-4" : ""}>
              {section.label && (!collapsed || mobileOpen) && (
                <p className="nav-section-label px-2">
                  {t.has(`nav.${getTranslationKey(section.label)}`)
                    ? t(`nav.${getTranslationKey(section.label)}`)
                    : section.label}
                </p>
              )}
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const isActive = item.href === activeHref;
                const translatedLabel = t.has(`nav.${getTranslationKey(item.label)}`)
                  ? t(`nav.${getTranslationKey(item.label)}`)
                  : item.label;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => {
                      if (mobileOpen && onCloseMobile) onCloseMobile();
                    }}
                    title={collapsed && !mobileOpen ? translatedLabel : undefined}
                    className={cn(
                      "nav-item",
                      isActive && "active",
                      collapsed && !mobileOpen && "justify-center px-0"
                    )}
                    style={{ height: 32 }}
                  >
                    <span className="nav-icon flex-shrink-0">{item.icon}</span>
                    {(!collapsed || mobileOpen) && <span className="truncate">{translatedLabel}</span>}
                  </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* User + collapse */}
        <div
          className="flex-shrink-0"
          style={{
            borderTop: "1px solid var(--color-sidebar-border)",
            paddingTop: 8,
            paddingRight: collapsed && !mobileOpen ? 6 : 8,
            paddingBottom: mobileOpen ? "max(16px, var(--safe-area-bottom, 16px))" : 8,
            paddingLeft: collapsed && !mobileOpen ? 6 : 8,
          }}
        >
          {(!collapsed || mobileOpen) && (
            <div className="flex items-center gap-2.5 px-2 py-2 rounded-md mb-1" style={{ background: "var(--color-sidebar-hover)" }}>
              <div
                className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0"
                style={{ backgroundColor: "var(--color-primary)" }}
              >
                {userName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-medium text-zinc-900 dark:text-white truncate leading-none mb-0.5">{userName}</p>
                <p className="text-[11px] leading-none truncate font-medium text-blue-600 dark:text-blue-400 mt-0.5" title={customRoleName || undefined}>
                  {customRoleName || (t.has(`roles.${role}`) ? t(`roles.${role}`) : (ROLE_LABELS[role] || role))}
                </p>
              </div>
            </div>
          )}
          <button
            onClick={() => {
              if (mobileOpen && onCloseMobile) {
                onCloseMobile();
              } else {
                onToggle();
              }
            }}
            type="button"
            className={cn("flex nav-item w-full touch-manipulation cursor-pointer", collapsed && !mobileOpen && "justify-center px-0")}
            style={{ height: 34 }}
            title={collapsed && !mobileOpen ? t("nav.collapse") : undefined}
          >
            {mobileOpen ? (
              <><PanelLeftClose className="w-4 h-4 flex-shrink-0 nav-icon" /><span className="text-[12px]">{t("nav.collapse")}</span></>
            ) : collapsed ? (
              <PanelLeft className="w-4 h-4 flex-shrink-0" />
            ) : (
              <><PanelLeftClose className="w-4 h-4 flex-shrink-0 nav-icon" /><span className="text-[12px]">{t("nav.collapse")}</span></>
            )}
          </button>
          {(!collapsed || mobileOpen) && (
            <div className="pt-2 text-[10px] text-zinc-400 dark:text-zinc-500 text-center truncate">
              <span>© {new Date().getFullYear()} </span>
              <a
                href="https://www.cicdtech.in/"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline font-medium text-zinc-600 dark:text-zinc-400"
              >
                CICD Tech
              </a>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
