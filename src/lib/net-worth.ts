import type { Account, Debt } from "@/lib/schemas";

const byBalance = (a: Account, b: Account) => b.balanceCents - a.balanceCents;
const total = (rows: { balanceCents: number }[]) =>
  rows.reduce((sum, row) => sum + row.balanceCents, 0);

export function netWorthSummary(accounts: Account[], debts: Debt[]) {
  const assetAccounts: Account[] = [];
  const liabilityAccounts: Account[] = [];
  const inactiveAccounts: Account[] = [];
  for (const account of accounts) {
    if (!account.active) inactiveAccounts.push(account);
    else if (account.type === "credit" || account.type === "loan") liabilityAccounts.push(account);
    else assetAccounts.push(account);
  }

  // Bank sync always updates the account, even when liability details for the
  // linked plan entry are unavailable. Use that balance once.
  const liabilityIds = new Set(liabilityAccounts.map((a) => a.id));
  const planDebts = debts.filter((d) => d.active && (!d.accountId || !liabilityIds.has(d.accountId)));
  const assets = total(assetAccounts);
  const accountLiabilities = total(liabilityAccounts);
  const liabilities = accountLiabilities + total(planDebts);
  return {
    assetAccounts: assetAccounts.sort(byBalance),
    liabilityAccounts: liabilityAccounts.sort(byBalance),
    inactiveAccounts,
    planDebts,
    assets,
    accountLiabilities,
    liabilities,
    netWorth: assets - liabilities,
  };
}
