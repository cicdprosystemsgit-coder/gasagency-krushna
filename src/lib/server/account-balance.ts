import "server-only";

import { prisma } from "@/lib/prisma";

/**
 * Recomputes PersonalAccount.currentBalance from its transactions.
 * Internal helper (server-only) — previously an unauthenticated server action.
 * Callers must already have authorized access to the account.
 */
export async function recalculateAccountBalance(accountId: string) {
  try {
    const account = await prisma.personalAccount.findUnique({
      where: { id: accountId },
      include: { transactions: true },
    });

    if (!account) throw new Error("Account not found");

    let balance = account.openingBalance;
    for (const txn of account.transactions) {
      if (
        [
          "INCOME",
          "RECEIVED_FROM",
          "UDHAARI_RECEIVED",
          "TRANSFER_IN",
          "AGENCY_DEPOSIT",
        ].includes(txn.type)
      ) {
        balance += txn.amount;
      } else {
        balance -= txn.amount;
      }
    }

    const updatedAccount = await prisma.personalAccount.update({
      where: { id: accountId },
      data: { currentBalance: balance },
    });

    return { success: true, currentBalance: updatedAccount.currentBalance };
  } catch (error) {
    console.error("[recalculateAccountBalance]", error);
    return { error: "Failed to recalculate balance" };
  }
}
