import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { Role } from "@/generated/prisma";

// Default application-wide static permission matrix fallback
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
    vehicles: ["create", "read", "update", "delete"],
    deliveries: ["create", "read", "update", "delete"],
    deliveryRequests: ["create", "read", "update", "delete"],
    deliveryPlan: ["create", "read", "update", "delete"],
    deliveryLedger: ["create", "read", "update", "delete"],
    transactions: ["create", "read", "update", "delete"],
    commercialSales: ["create", "read", "update", "delete"],
    creditLedger: ["create", "read", "update", "delete"],
    regulators: ["create", "read", "update", "delete"],
    accounts: ["create", "read", "update", "delete"],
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
    vehicles: ["create", "read", "update"],
    deliveries: ["create", "read", "update"],
    deliveryRequests: ["create", "read", "update"],
    deliveryPlan: ["create", "read", "update"],
    deliveryLedger: ["read"],
    transactions: ["create", "read", "update"],
    commercialSales: ["create", "read", "update"],
    creditLedger: ["create", "read", "update"],
    regulators: ["create", "read", "update"],
    accounts: ["read"],
    salaries: ["read"],
    mySalary: ["read"],
    expenses: ["create", "read"],
    myExpenses: ["create", "read"],
    expenseCategories: ["create", "read", "update"],
    companyPayments: ["create", "read", "update"],
    assets: ["create", "read", "update"],
    leaves: ["create", "read", "update"],
    attendance: ["create", "read", "update"],
    myAttendance: ["create", "read"],
    gstInvoices: ["create", "read", "update"],
    dailyClosings: ["create", "read", "update"],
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
    godown: ["create", "read", "update"],
    cylinderClosings: ["create", "read", "update"],
    deliveryRequests: ["create", "read", "update"],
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
    dailyClosings: ["create", "read"],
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
    cylinderClosings: ["create", "read", "update"],
    deliveryRequests: ["create", "read"],
    deliveryPlan: ["read"],
    deliveryLedger: ["create", "read", "update"],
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

/**
 * Checks if a user has permission to perform an action on a resource.
 * Uses request-scoped memoization to eliminate DB connection pool contention.
 */
export async function checkPermission(
  userId: string,
  resource: string,
  action: string
): Promise<boolean> {
  try {
    const user = await getCachedUser(userId);

    if (!user || !user.isActive) {
      return false;
    }

    if (user.role === Role.SYSTEM_ADMIN) {
      return true;
    }

    if (!user.agencyId) {
      return false;
    }

    const rolePermissions = await getCachedRolePermissions(user.agencyId, user.role, user.customRoleId);

    // 1. Check database for custom role override first
    if (user.customRoleId) {
      const customOverride = rolePermissions.find(
        (rp) => rp.role === user.customRoleId && rp.resource === resource && rp.action === action
      );
      if (customOverride !== undefined) {
        return customOverride.isAllowed;
      }
    }

    // 2. Check database for base role override
    const baseOverride = rolePermissions.find(
      (rp) => rp.role === user.role && rp.resource === resource && rp.action === action
    );
    if (baseOverride !== undefined) {
      return baseOverride.isAllowed;
    }

    // 3. Fall back to static permission matrix
    const roleDefaultRules = DEFAULT_PERMISSIONS[user.role];
    if (!roleDefaultRules) {
      return false;
    }

    const allowedActions = roleDefaultRules[resource];
    if (!allowedActions) {
      return false;
    }

    return allowedActions.includes(action);
  } catch (error) {
    console.error(`[checkPermission] Error for user ${userId} on ${resource}:${action}:`, error);
    return false;
  }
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
