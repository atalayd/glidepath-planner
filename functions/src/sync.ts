import type { Firestore } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { AccountSubtype, AccountType, type CreditCardLiability, type PlaidApi } from "plaid";

/** Mirrors the app's accountSchema type enum (src/lib/schemas.ts). */
type AppAccountType = "checking" | "savings" | "investment" | "credit" | "loan" | "other";

export type PlaidItem = {
  accessToken: string;
  itemId: string;
  householdId: string;
};

export type SyncCounts = {
  accounts: number;
  debtsUpdated: number;
};

const SAVINGS_SUBTYPES: readonly (AccountSubtype | null)[] = [
  AccountSubtype.Savings,
  AccountSubtype.Cd,
  AccountSubtype.MoneyMarket,
  AccountSubtype.Hsa,
];

export function mapAccountType(
  type: AccountType,
  subtype: AccountSubtype | null,
): AppAccountType {
  switch (type) {
    case AccountType.Depository:
      return SAVINGS_SUBTYPES.includes(subtype) ? "savings" : "checking";
    case AccountType.Investment:
    case AccountType.Brokerage:
      return "investment";
    case AccountType.Credit:
      return "credit";
    case AccountType.Loan:
      return "loan";
    default:
      return "other";
  }
}

function toCents(dollars: number | null | undefined): number {
  return Math.round((dollars ?? 0) * 100);
}

/**
 * Pull balances (and credit liabilities) for one Plaid item and upsert them
 * into households/{hid}/accounts, using the Plaid account_id as the doc id so
 * repeated syncs are idempotent. Credit accounts also refresh any debt doc
 * linked via debt.accountId.
 */
export async function syncPlaidItem(
  db: Firestore,
  plaid: PlaidApi,
  item: PlaidItem,
): Promise<SyncCounts> {
  const balanceRes = await plaid.accountsBalanceGet({ access_token: item.accessToken });
  const accounts = balanceRes.data.accounts;

  let creditLiabilities: CreditCardLiability[] = [];
  try {
    const liabRes = await plaid.liabilitiesGet({ access_token: item.accessToken });
    creditLiabilities = liabRes.data.liabilities.credit ?? [];
  } catch (err) {
    // Items whose institution doesn't support liabilities throw
    // PRODUCTS_NOT_SUPPORTED; balances alone are still worth syncing.
    logger.warn("liabilitiesGet failed; syncing balances only", {
      itemId: item.itemId,
      message: err instanceof Error ? err.message : String(err),
    });
  }

  const accountsCol = db.collection(`households/${item.householdId}/accounts`);
  const debtsCol = db.collection(`households/${item.householdId}/debts`);
  let debtsUpdated = 0;

  for (const account of accounts) {
    const ref = accountsCol.doc(account.account_id);
    const existing = await ref.get();
    const createdAt = existing.exists
      ? ((existing.get("createdAt") as number | undefined) ?? Date.now())
      : Date.now();

    await ref.set({
      name: account.official_name ?? account.name,
      type: mapAccountType(account.type, account.subtype),
      owner: "Household",
      balanceCents: toCents(account.balances.current),
      plaidItemId: item.itemId,
      plaidAccountId: account.account_id,
      active: true,
      createdAt,
    });

    const hasLiability = creditLiabilities.some((l) => l.account_id === account.account_id);
    if (account.type === AccountType.Credit && hasLiability) {
      const linkedDebts = await debtsCol.where("accountId", "==", account.account_id).get();
      for (const debtDoc of linkedDebts.docs) {
        await debtDoc.ref.update({
          balanceCents: toCents(account.balances.current),
          limitCents: toCents(account.balances.limit),
        });
        debtsUpdated += 1;
      }
    }
  }

  return { accounts: accounts.length, debtsUpdated };
}
