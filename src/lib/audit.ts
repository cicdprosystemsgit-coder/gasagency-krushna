import { prisma } from "@/lib/prisma";
import { evaluateAuditEventForAlert } from "@/lib/server/security-alerts";

export interface AuditParams {
  userId:     string;
  agencyId?:  string | null;
  action:     string;        // e.g. "CREATE_SALARY_DRAWING"
  entityType: string;        // e.g. "SalaryDrawing"
  entityId?:  string;
  before?:    object;        // snapshot before change
  after?:     object;        // snapshot after change
  ipAddress?: string;
}

/**
 * Write an immutable audit log entry.
 * Errors are swallowed — audit log failures must never break main operations.
 */
export async function writeAuditLog(params: AuditParams): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId:     params.userId,
        agencyId:   params.agencyId ?? null,
        action:     params.action,
        entityType: params.entityType,
        entityId:   params.entityId ?? null,
        details:    { before: params.before ?? null, after: params.after ?? null },
        ipAddress:  params.ipAddress ?? null,
      },
    });
    // Trigger real-time SYSTEM_ADMIN security alerts asynchronously without blocking callers
    void evaluateAuditEventForAlert({
      action: params.action,
      userId: params.userId,
      agencyId: params.agencyId,
      ipAddress: params.ipAddress,
      entityType: params.entityType,
      entityId: params.entityId,
    }).catch(() => {});
  } catch (e) {
    console.error("[AuditLog] Failed to write:", e);
  }
}

// ─── Convenience action constants ─────────────────────────────────────────────

export const AUDIT_ACTIONS = {
  // Staff
  CREATE_STAFF:        "CREATE_STAFF",
  UPDATE_STAFF:        "UPDATE_STAFF",
  PII_REVEAL:          "PII_REVEAL",          // Level 4 data shown unmasked (docs/DB_ENCRYPTION_PLAN.md)
  DELETE_STAFF:        "DELETE_STAFF",
  TOGGLE_STAFF:        "TOGGLE_STAFF",
  // Salary
  CREATE_SALARY:       "CREATE_SALARY_DRAWING",
  DELETE_SALARY:       "DELETE_SALARY_DRAWING",
  CREATE_ADVANCE:      "CREATE_ADVANCE",
  RECOVER_ADVANCE:     "RECOVER_ADVANCE",
  DELETE_ADVANCE:      "DELETE_ADVANCE",
  CREATE_BONUS:        "CREATE_BONUS",
  DELETE_BONUS:        "DELETE_BONUS",
  // Customer
  CREATE_CUSTOMER:     "CREATE_CUSTOMER",
  UPDATE_CUSTOMER:     "UPDATE_CUSTOMER",
  DELETE_CUSTOMER:     "DELETE_CUSTOMER",
  TOGGLE_CUSTOMER:     "TOGGLE_CUSTOMER",
  // Agency (system admin)
  CREATE_AGENCY:       "CREATE_AGENCY",
  UPDATE_AGENCY:       "UPDATE_AGENCY",
  UPDATE_AGENCY_STATUS:"UPDATE_AGENCY_STATUS",
  // Subscription read-only lock (docs/SUBSCRIPTION_LOCK_PLAN.md)
  SUBSCRIPTION_LOCK:      "SUBSCRIPTION_LOCK",
  SUBSCRIPTION_UNLOCK:    "SUBSCRIPTION_UNLOCK",
  SUBSCRIPTION_LOCK_AUTO: "SUBSCRIPTION_LOCK_AUTO",
  SUBSCRIPTION_EXTEND:    "SUBSCRIPTION_EXTEND",
  SUBSCRIPTION_SETTINGS:  "SUBSCRIPTION_SETTINGS",
  SUBSCRIPTION_PLAN:      "SUBSCRIPTION_PLAN",
  // Auth & Security
  LOGIN:               "LOGIN",
  LOGIN_FAILED:        "LOGIN_FAILED",
  ACCOUNT_LOCKED:      "ACCOUNT_LOCKED",
  TOKEN_REUSE:         "TOKEN_REUSE",
  LOGOUT:              "LOGOUT",
  CHANGE_PASSWORD:     "CHANGE_PASSWORD",
  VERIFY_AGENCY:       "VERIFY_AGENCY",
  REVOKE_SESSIONS:     "REVOKE_SESSIONS",
  SIGNUP_CAP_ALERT:    "SIGNUP_CAP_ALERT",
  PERMISSION_DENIED:   "PERMISSION_DENIED",
  ROLE_CHANGED:        "ROLE_CHANGED",
  PERMISSIONS_CHANGED: "PERMISSIONS_CHANGED",
  DATA_EXPORT:         "DATA_EXPORT",
  API_KEY_USED:        "API_KEY_USED",
  CROSS_TENANT_ACCESS: "CROSS_TENANT_ACCESS",
  BACKFILL_CREDIT:     "BACKFILL_CREDIT",
  // Phase 3
  CREATE_API_KEY:      "CREATE_API_KEY",
  REVOKE_API_KEY:      "REVOKE_API_KEY",
  CREATE_BRANCH:       "CREATE_BRANCH",
  UPDATE_BRANCH:       "UPDATE_BRANCH",
  ENABLE_2FA:          "ENABLE_2FA",
  DISABLE_2FA:         "DISABLE_2FA",
  // Direct UPI / Merchant Accounts
  CREATE_UPI_ACCOUNT:  "CREATE_UPI_ACCOUNT",
  UPDATE_UPI_ACCOUNT:  "UPDATE_UPI_ACCOUNT",
  DELETE_UPI_ACCOUNT:  "DELETE_UPI_ACCOUNT",
  ASSIGN_UPI_ACCOUNTS: "ASSIGN_UPI_ACCOUNTS",
  UPDATE_UPI_POLICY:   "UPDATE_UPI_POLICY",
} as const;

/** Alias matching Phase 3 naming convention */
export const createAuditLog = (params: Omit<AuditParams, "before" | "after"> & { oldData?: object; newData?: object }) =>
  writeAuditLog({ ...params, before: params.oldData, after: params.newData });
