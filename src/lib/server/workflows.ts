import "server-only";

/**
 * Workflow state machines (Phase 2, item 6 of docs/SECURITY_HARDENING_PLAN.md).
 *
 * Each table lists, for a target status, the statuses a record may move FROM.
 * Actions apply a transition with a conditional `updateMany` whose `where`
 * includes the allowed source statuses, and treat `count !== 1` as "already
 * processed". This makes approvals idempotent: a double-click or two reviewers
 * acting at once can never apply the same transition (and its payouts) twice.
 */

export type TransitionTable<S extends string> = Readonly<Partial<Record<S, readonly S[]>>>;

export const SALARY_REQUEST_FLOW: TransitionTable<
  "PENDING" | "MANAGER_APPROVED" | "APPROVED" | "REJECTED"
> = {
  MANAGER_APPROVED: ["PENDING"],
  APPROVED: ["PENDING", "MANAGER_APPROVED"],
  REJECTED: ["PENDING", "MANAGER_APPROVED"],
};

export const EMPLOYEE_EXPENSE_FLOW: TransitionTable<
  "PENDING" | "MANAGER_APPROVED" | "APPROVED" | "REJECTED"
> = {
  MANAGER_APPROVED: ["PENDING"],
  APPROVED: ["PENDING", "MANAGER_APPROVED"],
  REJECTED: ["PENDING", "MANAGER_APPROVED"],
};

/** Statuses a record may be in to move to `to` (empty → transition not allowed). */
export function allowedFrom<S extends string>(table: TransitionTable<S>, to: S): S[] {
  return [...(table[to] ?? [])];
}

export class TransitionConflict extends Error {
  constructor(message = "This request was already processed by someone else. Please refresh.") {
    super(message);
    this.name = "TransitionConflict";
  }
}
