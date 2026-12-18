import { describe, expect, it } from "vitest";
import { buildSchedule } from "@/engine/schedule";
import type { Account, Debt, Expense, Income } from "@/lib/schemas";
import { currentIsoDate, toSchedule } from "@/lib/toSchedule";

const TODAY = "2026-03-10";

const debt = (over: Partial<Debt> & { id: string }): Debt => ({
  name: over.id,
  kind: "card",
  owner: "Owner",
  balanceCents: 1_000_00,
  limitCents: 0,
  promoEndMonth: null,
  apr: null,
  deferredInterest: false,
  paymentCents: 100_00,
  paidFrom: null,
  dueDay: 15,
  active: true,
  createdAt: 0,
  ...over,
});

const expense = (over: Partial<Expense> & { id: string }): Expense => ({
  name: over.id,
  amountCents: 50_00,
  category: "other",
  paidFrom: null,
  dueDay: 5,
  createdAt: 0,
  ...over,
});

const income = (over: Partial<Income> & { id: string }): Income => ({
  name: over.id,
  amountCents: 2_000_00,
  dueDay: 1,
  createdAt: 0,
  ...over,
});

const account = (over: Partial<Account> & { id: string }): Account => ({
  name: over.id,
  type: "checking",
  owner: "Owner",
  balanceCents: 500_00,
  plaidItemId: null,
  plaidAccountId: null,
  active: true,
  createdAt: 0,
  ...over,
});

const build = (
  parts: { debts?: Debt[]; incomes?: Income[]; expenses?: Expense[]; accounts?: Account[] },
) =>
  toSchedule(TODAY, 30, parts.debts ?? [], parts.incomes ?? [], parts.expenses ?? [], parts.accounts ?? []);

describe("currentIsoDate", () => {
  it("formats the local calendar date with zero padding", () => {
    expect(currentIsoDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("toSchedule: debt items", () => {
  it("maps an active card with a balance", () => {
    const nextDue = { date: "2026-03-20", amountCents: 75_00 };
    const { items } = build({
      debts: [debt({ id: "c", payFromAccountId: "a", nextDue, startMonth: "2026-01" })],
    });
    expect(items).toEqual([
      {
        id: "c",
        label: "c",
        kind: "debt",
        accountId: "a",
        amountCents: 100_00,
        dueDay: 15,
        nextDue,
        remainingCents: 1_000_00,
        payInFull: false,
        firstMonth: "2026-01",
        lastMonth: null,
      },
    ]);
  });

  it("skips an active card with a zero balance", () => {
    expect(build({ debts: [debt({ id: "c", balanceCents: 0 })] }).items).toEqual([]);
  });

  it("maps an inactive card as pay-in-full using the typical statement", () => {
    const { items } = build({
      debts: [debt({ id: "c", active: false, balanceCents: 40_00, typicalStatementCents: 300_00 })],
    });
    expect(items[0]).toMatchObject({
      accountId: null,
      amountCents: 300_00,
      remainingCents: 40_00,
      payInFull: true,
      firstMonth: null,
      lastMonth: null,
    });
  });

  it("uses 0 for an inactive card without a typical statement", () => {
    const { items } = build({ debts: [debt({ id: "c", active: false })] });
    expect(items[0]).toMatchObject({ amountCents: 0, payInFull: true });
  });

  it("maps an active loan with its payment window and no remaining cap", () => {
    const { items } = build({
      debts: [debt({ id: "l", kind: "loan", startMonth: "2026-02", endMonth: "2027-02" })],
    });
    expect(items[0]).toMatchObject({
      amountCents: 100_00,
      remainingCents: null,
      payInFull: false,
      firstMonth: "2026-02",
      lastMonth: "2027-02",
    });
  });

  it("skips an inactive loan", () => {
    expect(build({ debts: [debt({ id: "l", kind: "loan", active: false })] }).items).toEqual([]);
  });
});

describe("toSchedule: expense and income items", () => {
  it("skips card-paid expenses and maps the rest", () => {
    const { items } = build({
      expenses: [
        expense({ id: "streaming", paidFrom: "card" }),
        expense({ id: "rent", amountCents: 900_00, dueDay: 1, payFromAccountId: "a" }),
      ],
    });
    expect(items).toEqual([
      {
        id: "rent",
        label: "rent",
        kind: "expense",
        accountId: "a",
        amountCents: 900_00,
        dueDay: 1,
        nextDue: null,
        remainingCents: null,
        payInFull: false,
        firstMonth: null,
        lastMonth: null,
      },
    ]);
  });

  it("maps an income with its deposit account and next deposit", () => {
    const nextDue = { date: "2026-03-14", amountCents: 1_500_00 };
    const { items } = build({
      incomes: [income({ id: "pay", depositAccountId: "a", nextDue })],
    });
    expect(items[0]).toMatchObject({
      kind: "income",
      accountId: "a",
      amountCents: 2_000_00,
      dueDay: 1,
      nextDue,
      remainingCents: null,
      payInFull: false,
    });
  });

  it("normalises missing optional fields to null", () => {
    const { items } = build({ incomes: [income({ id: "pay" })], expenses: [expense({ id: "e" })] });
    expect(items.map((i) => [i.accountId, i.nextDue])).toEqual([
      [null, null],
      [null, null],
    ]);
  });
});

describe("toSchedule: accounts", () => {
  it("keeps only active accounts referenced by an item, in input order", () => {
    const { accounts } = build({
      accounts: [
        account({ id: "b" }),
        account({ id: "unused" }),
        account({ id: "closed", active: false }),
        account({ id: "a" }),
      ],
      expenses: [
        expense({ id: "e1", payFromAccountId: "a" }),
        expense({ id: "e2", payFromAccountId: "b" }),
        expense({ id: "e3", payFromAccountId: "closed" }),
      ],
    });
    expect(accounts.map((a) => a.id)).toEqual(["b", "a"]);
  });

  it("excludes non-cash accounts, leaving their items unscheduled", () => {
    const types = ["credit", "loan", "investment", "property", "other"] as const;
    const input = build({
      accounts: [
        account({ id: "chk" }),
        account({ id: "sav", type: "savings" }),
        ...types.map((type) => account({ id: type, type })),
      ],
      expenses: [
        expense({ id: "e-chk", payFromAccountId: "chk" }),
        expense({ id: "e-sav", payFromAccountId: "sav" }),
        ...types.map((type) => expense({ id: `e-${type}`, payFromAccountId: type })),
      ],
    });
    expect(input.accounts.map((a) => a.id)).toEqual(["chk", "sav"]);
    const result = buildSchedule(input);
    expect(result.unscheduled.map((u) => [u.itemId, u.reason]).sort()).toEqual(
      types.map((type) => [`e-${type}`, "no-account"]).sort(),
    );
  });

  it("uses balanceAsOf, or yesterday when none is recorded", () => {
    const { accounts } = build({
      accounts: [account({ id: "a", balanceAsOf: "2026-03-01" }), account({ id: "b" })],
      expenses: [
        expense({ id: "e1", payFromAccountId: "a" }),
        expense({ id: "e2", payFromAccountId: "b" }),
      ],
    });
    expect(accounts.map((a) => [a.id, a.asOf, a.balanceCents])).toEqual([
      ["a", "2026-03-01", 500_00],
      ["b", "2026-03-09", 500_00],
    ]);
  });
});

describe("toSchedule: fundingAccountId", () => {
  const accounts = [account({ id: "a" }), account({ id: "b" })];

  it("picks the account with the largest total income deposited", () => {
    const { fundingAccountId } = build({
      accounts,
      incomes: [
        income({ id: "i1", amountCents: 1_000_00, depositAccountId: "a" }),
        income({ id: "i2", amountCents: 700_00, depositAccountId: "b" }),
        income({ id: "i3", amountCents: 500_00, depositAccountId: "b" }),
      ],
    });
    expect(fundingAccountId).toBe("b");
  });

  it("is null when no income has a mapped deposit account", () => {
    expect(
      build({
        accounts,
        incomes: [income({ id: "i1" }), income({ id: "i2", depositAccountId: "missing" })],
        expenses: [expense({ id: "e", payFromAccountId: "a" })],
      }).fundingAccountId,
    ).toBeNull();
  });

  it("breaks ties by account order", () => {
    const { fundingAccountId } = build({
      accounts,
      incomes: [
        income({ id: "i1", depositAccountId: "b" }),
        income({ id: "i2", depositAccountId: "a" }),
      ],
    });
    expect(fundingAccountId).toBe("a");
  });
});
