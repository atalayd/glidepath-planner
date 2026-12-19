import { describe, expect, it } from "vitest";
import { netWorthSummary } from "@/lib/net-worth";
import type { Account, Debt } from "@/lib/schemas";

const credit: Account = {
  id: "card", type: "credit", name: "Sample card", owner: "Household",
  balanceCents: 350_00, active: true, createdAt: 0,
  plaidAccountId: "card", plaidItemId: "sample",
};
const debt: Debt = {
  id: "plan", accountId: "card", kind: "card", name: "Sample card", owner: "Household",
  balanceCents: 500_00, active: true, createdAt: 0, paymentCents: 50_00,
  limitCents: 0, promoEndMonth: null, apr: null, deferredInterest: false,
  dueDay: null, paidFrom: null,
};

describe("net worth", () => {
  it("counts the synced balance once even when the linked plan balance is stale", () => {
    const savings: Account = { ...credit, id: "cash", type: "savings", balanceCents: 900_00 };
    const result = netWorthSummary([savings, credit], [debt]);
    expect(result.liabilities).toBe(350_00);
    expect(result.netWorth).toBe(550_00);
    expect(result.planDebts).toHaveLength(0);
  });

  it("keeps a plan debt when its linked account is inactive or gone", () => {
    expect(netWorthSummary([{ ...credit, active: false }], [debt]).netWorth).toBe(-500_00);
    expect(netWorthSummary([], [debt]).netWorth).toBe(-500_00);
  });

  it("never merges by name, payment source, or balance and excludes inactive debts", () => {
    const manual = { ...debt, accountId: null, payFromAccountId: "card", balanceCents: 350_00 };
    const inactive = { ...manual, id: "old", active: false };
    expect(netWorthSummary([credit], [manual, inactive]).liabilities).toBe(700_00);
  });
});
