import { ymAdd } from "@/engine";
import { isoAddDays, isoOnDay } from "@/engine/day";
import type {
  Account, Checkin, Debt, Expense, Household, Income, PlannedEvent, Snapshot, Tag,
} from "@/lib/schemas";
import { demoCheckin } from "@/lib/demo-checkin";
import { currentYearMonth } from "@/lib/toPlan";
import { currentIsoDate } from "@/lib/toSchedule";

/** Fresh fictional household each session. Dates roll with the local calendar. */
export function createDemoData(now = new Date()) {
  const month = currentYearMonth(now);
  const yesterday = isoAddDays(currentIsoDate(now), -1);
  const createdAt = now.getTime();
  const household: Household = {
    id: "demo",
    name: "Sample household",
    memberUids: ["demo"],
    currency: "USD",
    strategy: "deadline-first",
    manualPriority: [],
    extraMonthlyCents: 0,
    createdAt,
  };

  const account = {
    owner: "Shared", active: true, balanceAsOf: yesterday,
    plaidItemId: null, plaidAccountId: null, createdAt,
  };
  const accounts: Account[] = [
    { ...account, id: "checking", name: "Everyday checking", type: "checking", balanceCents: 436_250 },
    { ...account, id: "bills", name: "Rent checking", type: "checking", balanceCents: 43_000 },
    { ...account, id: "reserve", name: "Emergency fund", type: "savings", balanceCents: 845_000 },
    { ...account, id: "retirement", name: "Retirement", owner: "Personal", type: "investment", balanceCents: 3_282_400 },
    { ...account, id: "car", name: "Family car", type: "property", balanceCents: 1_460_000 },
  ];

  const billing = { payFromAccountId: "checking", paidFrom: "Everyday checking", createdAt };
  const card = {
    ...billing, kind: "card" as const, active: true, deferredInterest: false, apr: 0,
    promoStartMonth: ymAdd(month, -3),
  };
  const debts: Debt[] = [
    {
      ...card, id: "moving", name: "Moving card", owner: "Shared",
      balanceCents: 224_000, limitCents: 400_000, paymentCents: 28_000,
      dueDay: 8, promoEndMonth: ymAdd(month, 3),
    },
    {
      ...card, id: "furniture", name: "Furniture card", owner: "Shared",
      balanceCents: 398_000, limitCents: 600_000, paymentCents: 25_000,
      dueDay: 16, promoEndMonth: ymAdd(month, 14),
    },
    {
      ...card, id: "travel", name: "Travel card", owner: "Personal",
      balanceCents: 315_000, limitCents: 800_000, paymentCents: 22_500,
      dueDay: 20, promoEndMonth: ymAdd(month, 11),
    },
    {
      ...card, id: "computer", name: "Laptop card", owner: "Personal",
      balanceCents: 138_000, limitCents: 300_000, paymentCents: 23_000,
      dueDay: 25, promoEndMonth: ymAdd(month, 7),
    },
    {
      ...billing, kind: "loan", id: "auto", name: "Car loan", owner: "Shared",
      balanceCents: 320_000, limitCents: 0, paymentCents: 32_000, dueDay: 12,
      active: true, apr: 0, deferredInterest: false, promoEndMonth: null,
      startMonth: ymAdd(month, -26), endMonth: ymAdd(month, 9),
    },
  ];

  const incomes: Income[] = [1, 15].map((dueDay, i) => ({
    id: `pay-${dueDay}`, name: i === 0 ? "Paycheck" : "Midmonth paycheck",
    dueDay, amountCents: 315_000, depositAccountId: "checking", createdAt,
  }));
  const expenses: Expense[] = [
    {
      id: "rent", name: "Rent", category: "housing", amountCents: 178_000, dueDay: 24,
      payFromAccountId: "bills", paidFrom: "Rent checking", createdAt,
    },
    { ...billing, id: "food", name: "Groceries", category: "food", amountCents: 56_000, dueDay: 5 },
    { ...billing, id: "power", name: "Electricity", category: "utilities", amountCents: 11_400, dueDay: 10 },
    { ...billing, id: "phone", name: "Phone", category: "utilities", amountCents: 6_200, dueDay: 18 },
    { ...billing, id: "insurance", name: "Car insurance", category: "insurance", amountCents: 18_500, dueDay: 22 },
    { ...billing, id: "internet", name: "Internet", category: "utilities", amountCents: 6_500, dueDay: 27 },
  ];
  const tags: Tag[] = [{ id: "payoff", name: "Payoff", colorSlot: 2, createdAt }];
  const planned: PlannedEvent[] = [
    {
      id: "extra", kind: "extra-payment", label: "Extra payment from savings",
      startMonth: ymAdd(month, 2), amountCents: 100_000, enabled: true,
      targetDebtId: null, promoMonths: null, paymentCents: null, termMonths: null,
      aprBps: null, tagIds: ["payoff"], createdAt,
    },
  ];

  // The Net Worth page adds today's actual snapshot when opened.
  const assets = accounts.reduce((sum, a) => sum + a.balanceCents, 0);
  const liabilities = debts.reduce((sum, d) => sum + d.balanceCents, 0);
  const monthlyPayments = debts.reduce((sum, d) => sum + d.paymentCents, 0);
  const snapshots: Snapshot[] = [3200, 2670, 4100, 1950, 1230, 3180, 800, 320].map((gap, i, gaps) => {
    const monthsAgo = gaps.length - i;
    const id = isoOnDay(ymAdd(month, -monthsAgo), now.getDate());
    return {
      id, createdAt: new Date(id + "T12:00:00").getTime(),
      assetsCents: assets - gap * 100,
      liabilitiesCents: liabilities + monthsAgo * monthlyPayments,
    };
  });
  const checkins: Checkin[] = [demoCheckin(month, debts, createdAt)];
  return { household, debts, incomes, expenses, tags, planned, accounts, snapshots, checkins };
}
