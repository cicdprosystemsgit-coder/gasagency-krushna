import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { Role } from "@/generated/prisma";
import { PAGE_TAB_REGISTRY, tabActionKey } from "@/lib/rbac-tabs";

// Default application-wide static permission matrix fallback.
// SERVER-ENFORCED: server actions check their [resource, action] against this
// matrix (after Access Management overrides) via @/lib/server/guard. Phase 1
// audit aligned MANAGER / GODOWN_KEEPER / DELIVERY_BOY entries with the roles
// the actions already allowed in code.
export const DEFAULT_PERMISSIONS: Record<Role, Record<string, string[]>> = {
  SYSTEM_ADMIN: {
    agency: ["create", "read", "update", "delete"],
    user: ["create", "read", "update", "delete"],
    subscription: ["create", "read", "update", "delete"],
    demoRequests: ["create", "read", "update", "delete"],
    systemSettings: ["create", "read", "update", "delete"],
    impersonation: ["read", "update"],
  },
  ADMIN: {
    customers: ["create", "read", "update", "delete"],
    products: ["create", "read", "update", "delete"],
    inventory: ["create", "read", "update", "delete"],
    godown: ["create", "read", "update", "delete"],
    godownDayEnd: ["create", "read", "update", "delete"],
    vehicles: ["create", "read", "update", "delete"],
    deliveries: ["create", "read", "update", "delete"],
    myDeliveries: ["create", "read", "update", "delete"],
    deliveryRequests: ["create", "read", "update", "delete"],
    deliveryCount: ["create", "read", "update", "delete"],
    deliveryPlan: ["create", "read", "update", "delete"],
    deliveryLedger: ["create", "read", "update", "delete"],
    monthlyReport: ["create", "read", "update", "delete"],
    transactions: ["create", "read", "update", "delete"],
    commercialSales: ["create", "read", "update", "delete"],
    creditLedger: ["create", "read", "update", "delete"],
    regulators: ["create", "read", "update", "delete"],
    accounts: ["create", "read", "update", "delete"],
    personalAccounts: ["create", "read", "update", "delete"],
    agencyAccount: ["create", "read", "update", "delete"],
    fundTransfer: ["create", "read", "update", "delete"],
    taxSummary: ["create", "read", "update", "delete"],
    cashierVerification: ["create", "read", "update", "delete"],
    salaries: ["create", "read", "update", "delete"],
    mySalary: ["create", "read", "update", "delete"],
    expenses: ["create", "read", "update", "delete"],
    myExpenses: ["create", "read", "update", "delete"],
    expenseCategories: ["create", "read", "update", "delete"],
    companyPayments: ["create", "read", "update", "delete"],
    assets: ["create", "read", "update", "delete"],
    leaves: ["create", "read", "update", "delete"],
    attendance: ["create", "read", "update", "delete"],
    myAttendance: ["create", "read", "update", "delete"],
    gstInvoices: ["create", "read", "update", "delete"],
    dailyClosings: ["create", "read", "update", "delete"],
    cylinderClosings: ["create", "read", "update", "delete"],
    branches: ["create", "read", "update", "delete"],
    staff: ["create", "read", "update", "delete"],
    approvals: ["create", "read", "update", "delete"],
    paymentReceipts: ["create", "read", "update", "delete"],
    documents: ["create", "read", "update", "delete"],
    complaints: ["create", "read", "update", "delete"],
    customerPortal: ["create", "read", "update", "delete"],
    apiKeys: ["create", "read", "update", "delete"],
    apiDocs: ["create", "read", "update", "delete"],
    security: ["create", "read", "update", "delete"],
    billing: ["create", "read", "update", "delete"],
    branding: ["create", "read", "update", "delete"],
    accessManagement: ["create", "read", "update", "delete"],
    analytics: ["create", "read", "update", "delete"],
    export: ["create", "read", "update", "delete"],
    stock: ["create", "read", "update", "delete"],
    dailySheet: ["create", "read", "update", "delete"],
    monthlyRecords: ["create", "read", "update", "delete"],
  },
  MANAGER: {
    customers: ["create", "read", "update"],
    products: ["read"],
    inventory: ["create", "read", "update"],
    godown: ["create", "read", "update"],
    godownDayEnd: ["create", "read", "update"],
    vehicles: ["create", "read", "update"],
    deliveries: ["create", "read", "update"],
    deliveryRequests: ["create", "read", "update"],
    deliveryPlan: ["create", "read", "update"],
    deliveryCount: ["read", "update"], // review delivery-boy count requests
    deliveryLedger: ["read"],
    transactions: ["create", "read", "update", "delete"],
    commercialSales: ["create", "read", "update", "delete"],
    creditLedger: ["create", "read", "update"],
    regulators: ["create", "read", "update"],
    accounts: ["read"],
    salaries: ["create", "read", "update", "delete"],
    mySalary: ["read"],
    expenses: ["create", "read", "update"],
    myExpenses: ["create", "read"],
    expenseCategories: ["create", "read", "update"],
    companyPayments: ["create", "read", "update"],
    assets: ["create", "read", "update"],
    leaves: ["create", "read", "update"],
    attendance: ["create", "read", "update"],
    myAttendance: ["create", "read"],
    gstInvoices: ["create", "read", "update"],
    dailyClosings: ["create", "read", "update"],
    cashierVerification: ["read", "update"],
    cylinderClosings: ["create", "read", "update"],
    branches: ["read"],
    staff: ["read"],
    approvals: ["create", "read", "update"],
    paymentReceipts: ["create", "read"],
    documents: ["create", "read"],
    complaints: ["create", "read", "update"],
    customerPortal: ["create", "read", "update"],
    billing: ["read"],
    branding: ["read"],
    accessManagement: ["read"],
    analytics: ["read"],
    export: ["read"],
    stock: ["create", "read", "update"],
    dailySheet: ["create", "read", "update"],
    monthlyRecords: ["create", "read", "update"],
  },
  GODOWN_KEEPER: {
    inventory: ["read", "update"],
    godown: ["create", "read", "update", "delete"],
    godownDayEnd: ["create", "read", "update"],
    cylinderClosings: ["create", "read", "update"],
    deliveryRequests: ["create", "read", "update"],
    deliveryCount: ["read", "update"], // review delivery-boy count requests
    vehicles: ["create", "read", "update"],
    deliveries: ["create", "read", "update"],
    deliveryPlan: ["read"],
    approvals: ["read", "update"],
    leaves: ["create", "read"],
    attendance: ["create", "read"],
    myAttendance: ["create", "read"],
    expenses: ["create", "read"],
    myExpenses: ["create", "read"],
    salaries: ["read"],
    mySalary: ["read"],
    stock: ["create", "read", "update"],
    dailySheet: ["create", "read", "update"],
    monthlyRecords: ["create", "read", "update"],
  },
  CASHIER: {
    customers: ["create", "read", "update"],
    transactions: ["create", "read"],
    commercialSales: ["create", "read"],
    creditLedger: ["create", "read"],
    regulators: ["create", "read"],
    gstInvoices: ["create", "read"],
    inventory: ["read"],
    leaves: ["create", "read"],
    attendance: ["create", "read"],
    myAttendance: ["create", "read"],
    salaries: ["read"],
    mySalary: ["read"],
    expenses: ["create", "read"],
    myExpenses: ["create", "read"],
    dailyClosings: ["create", "read", "update"],
    cashierVerification: ["create", "read", "update"],
    approvals: ["read"],
    accounts: ["read"],
    dailySheet: ["read"],
    monthlyRecords: ["read"],
    paymentReceipts: ["create", "read"],
    customerPortal: ["read"],
    stock: ["read"],
  },
  STAFF: {
    customers: ["create", "read", "update"],
    transactions: ["create", "read"],
    commercialSales: ["create", "read"],
    creditLedger: ["create", "read"],
    regulators: ["create", "read"],
    gstInvoices: ["create", "read"],
    inventory: ["read"],
    leaves: ["create", "read"],
    attendance: ["create", "read"],
    myAttendance: ["create", "read"],
    salaries: ["read"],
    mySalary: ["read"],
    myExpenses: ["create", "read"],
    paymentReceipts: ["create", "read"],
    customerPortal: ["create", "read"],
    stock: ["create", "read", "update"],
    dailySheet: ["create", "read", "update"],
    monthlyRecords: ["create", "read", "update"],
  },
  DELIVERY_BOY: {
    deliveries: ["read", "update"],
    myDeliveries: ["read", "update"],
    cylinderClosings: ["create", "read", "update"],
    deliveryRequests: ["create", "read"],
    deliveryCount: ["create", "read"],
    deliveryPlan: ["read"],
    dailyClosings: ["create", "read"], // own daily closing (delivery-boy/daily-closing)
    deliveryLedger: ["create", "read", "update"],
    monthlyReport: ["read"],
    leaves: ["create", "read"],
    attendance: ["create", "read"],
    myAttendance: ["create", "read"],
    myExpenses: ["create", "read"],
    salaries: ["read"],
    mySalary: ["read"],
  },
};

// Request-scoped user lookup cached across concurrent calls in a single HTTP request
const getCachedUser = cache(async (userId: string) => {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, customRoleId: true, agencyId: true, isActive: true },
  });
});

// Request-scoped role permissions lookup for an agency
const getCachedRolePermissions = cache(async (agencyId: string, role: string, customRoleId?: string | null) => {
  const rolesToCheck = [role, customRoleId].filter(Boolean) as string[];
  return prisma.rolePermission.findMany({
    where: {
      agencyId,
      role: { in: rolesToCheck },
    },
  });
});

// Request-scoped user permissions lookup for a specific user override
const getCachedUserPermissions = cache(async (agencyId: string, userId: string) => {
  return prisma.userPermission.findMany({
    where: { agencyId, userId },
  });
});

export interface PermissionOverrideRow {
  resource: string;
  action: string;
  isAllowed: boolean;
}

export interface RolePermissionOverrideRow extends PermissionOverrideRow {
  role: string;
}

/**
 * Pure RBAC decision function.
 * Precedence: User Override -> Custom Role -> Base Role -> Tab Default -> DEFAULT_PERMISSIONS.
 */
export function evaluatePermission(params: {
  user: {
    isActive: boolean;
    role: Role;
    agencyId: string | null;
    customRoleId: string | null;
  } | null;
  resource: string;
  action: string;
  rolePermissions: readonly RolePermissionOverrideRow[];
  userPermissions: readonly PermissionOverrideRow[];
}): boolean {
  const { user, resource, action, rolePermissions, userPermissions } = params;
  if (!user || !user.isActive) return false;
  if (user.role === Role.SYSTEM_ADMIN || user.role === Role.ADMIN) return true;
  if (!user.agencyId) return false;

  // 1. Check per-user override first
  const userOverride = userPermissions.find(
    (up) => up.resource === resource && up.action === action
  );
  if (userOverride !== undefined) return userOverride.isAllowed;

  // 2. Check database for custom role override
  if (user.customRoleId) {
    const customOverride = rolePermissions.find(
      (rp) => rp.role === user.customRoleId && rp.resource === resource && rp.action === action
    );
    if (customOverride !== undefined) return customOverride.isAllowed;
  }

  // 3. Check database for base role override
  const baseOverride = rolePermissions.find(
    (rp) => rp.role === user.role && rp.resource === resource && rp.action === action
  );
  if (baseOverride !== undefined) return baseOverride.isAllowed;

  // 4. Backward-compatible tab default: tabs are allowed by default unless explicitly denied
  if (action.startsWith("tab:")) return true;

  // 5. Fall back to static CRUD matrix
  const roleDefaultRules = DEFAULT_PERMISSIONS[user.role];
  if (!roleDefaultRules) return false;
  const allowedActions = roleDefaultRules[resource];
  if (!allowedActions) return false;

  return allowedActions.includes(action);
}

/**
 * Checks if a user has permission to perform an action on a resource (or tab:<tabKey>).
 * Precedence: User Override -> Custom Role -> System Role -> Default Rule.
 */
export async function checkPermission(
  userId: string,
  resource: string,
  action: string
): Promise<boolean> {
  try {
    const user = await getCachedUser(userId);
    if (!user || !user.isActive) return false;
    if (user.role === Role.SYSTEM_ADMIN || user.role === Role.ADMIN) return true;
    if (!user.agencyId) return false;

    const [rolePermissions, userPermissions] = await Promise.all([
      getCachedRolePermissions(user.agencyId, user.role, user.customRoleId),
      getCachedUserPermissions(user.agencyId, user.id),
    ]);

    return evaluatePermission({ user, resource, action, rolePermissions, userPermissions });
  } catch (error) {
    console.error(`[checkPermission] Error for user ${userId} on ${resource}:${action}:`, error);
    return false;
  }
}

/**
 * Resolves the effective allowed tab keys for every multi-tab resource for the given user.
 * Returns null for ADMIN / SYSTEM_ADMIN (meaning unrestricted access to all tabs).
 */
export async function getUserTabPermissionsMap(
  userId: string,
  role: string,
  customRoleId?: string | null,
  agencyId?: string | null
): Promise<Record<string, string[]> | null> {
  if (role === Role.ADMIN || role === Role.SYSTEM_ADMIN) {
    return null;
  }
  if (!agencyId) return {};

  const [rolePermissions, userPermissions] = await Promise.all([
    getCachedRolePermissions(agencyId, role, customRoleId),
    getCachedUserPermissions(agencyId, userId),
  ]);

  const result: Record<string, string[]> = {};

  for (const cfg of PAGE_TAB_REGISTRY) {
    const allowed: string[] = [];
    for (const tab of cfg.tabs) {
      const act = tabActionKey(tab.key);

      const userOv = userPermissions.find(
        (up) => up.resource === cfg.resource && up.action === act
      );
      if (userOv !== undefined) {
        if (userOv.isAllowed) allowed.push(tab.key);
        continue;
      }

      if (customRoleId) {
        const customOv = rolePermissions.find(
          (rp) => rp.role === customRoleId && rp.resource === cfg.resource && rp.action === act
        );
        if (customOv !== undefined) {
          if (customOv.isAllowed) allowed.push(tab.key);
          continue;
        }
      }

      const baseOv = rolePermissions.find(
        (rp) => rp.role === role && rp.resource === cfg.resource && rp.action === act
      );
      if (baseOv !== undefined) {
        if (baseOv.isAllowed) allowed.push(tab.key);
        continue;
      }

      allowed.push(tab.key);
    }
    result[cfg.resource] = allowed;
  }

  return result;
}

/**
 * Seed default role permissions in DB for an agency if they don't exist,
 * or reset them to default.
 */
export async function seedDefaultPermissions(agencyId: string, role: Role) {
  const roleDefaultRules = DEFAULT_PERMISSIONS[role];
  if (!roleDefaultRules) return;

  const dataToInsert = [];
  for (const [resource, actions] of Object.entries(roleDefaultRules)) {
    for (const action of actions) {
      dataToInsert.push({
        agencyId,
        role,
        resource,
        action,
        isAllowed: true,
      });
    }
  }

  // Create permissions inside a transaction to prevent duplicates
  await prisma.$transaction(
    dataToInsert.map((item) =>
      prisma.rolePermission.upsert({
        where: {
          agencyId_role_resource_action: {
            agencyId: item.agencyId,
            role: item.role,
            resource: item.resource,
            action: item.action,
          },
        },
        create: item,
        update: { isAllowed: true },
      })
    )
  );
}
