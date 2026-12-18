import { isoAddDays } from "@/engine/day";
import type { IsoDate, ScheduleAccount, ScheduleInput, ScheduleItem } from "@/engine/schedule";
import type { Account, Debt, Expense, Income } from "@/lib/schemas";

/** Local calendar date; the only place the schedule path touches the wall clock. */
export function currentIsoDate(now: Date = new Date()): IsoDate {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function debtItem(d: Debt): ScheduleItem | null {
  if (!d.active) return null;
  const base = {
    id: d.id,
    label: d.name,
    kind: "debt" as const,
    accountId: d.payFromAccountId ?? null,
    dueDay: d.dueDay,
    nextDue: d.nextDue ?? null,
  };
  if (d.kind === "loan") {
    return {
      ...base,
      amountCents: d.paymentCents,
      remainingCents: null,
      payInFull: false,
      firstMonth: d.startMonth ?? null,
      lastMonth: d.endMonth ?? null,
    };
  }
  if (d.balanceCents === 0) return null;
  return {
    ...base,
    amountCents: d.paymentCents,
    remainingCents: d.balanceCents,
    payInFull: false,
    firstMonth: d.startMonth ?? null,
    lastMonth: null,
  };
}

/** Inactive cards are this household's pay-in-full cards: they keep a calendar entry. */
function payInFullItem(d: Debt): ScheduleItem {
  return {
    id: d.id,
    label: d.name,
    kind: "debt",
    accountId: d.payFromAccountId ?? null,
    amountCents: d.typicalStatementCents ?? 0,
    dueDay: d.dueDay,
    nextDue: d.nextDue ?? null,
    remainingCents: d.balanceCents,
    payInFull: true,
    firstMonth: null,
    lastMonth: null,
  };
}

const recurring = {
  nextDue: null,
  remainingCents: null,
  payInFull: false,
  firstMonth: null,
  lastMonth: null,
} as const;

/**
 * Maps Firestore data to the schedule engine's input. Only the accounts that
 * bills are paid from or income lands in are included, and only cash
 * (checking/savings) ones: a bill pointed at a credit or loan account must not
 * count that balance as spendable cash.
 */
export function toSchedule(
  today: IsoDate,
  horizonDays: number,
  debts: Debt[],
  incomes: Income[],
  expenses: Expense[],
  accounts: Account[],
): ScheduleInput {
  const debtItems = debts.flatMap((d): ScheduleItem[] => {
    const item = d.kind === "card" && !d.active ? payInFullItem(d) : debtItem(d);
    return item ? [item] : [];
  });
  const expenseItems = expenses
    .filter((e) => e.paidFrom !== "card")
    .map(
      (e): ScheduleItem => ({
        ...recurring,
        id: e.id,
        label: e.name,
        kind: "expense",
        accountId: e.payFromAccountId ?? null,
        amountCents: e.amountCents,
        dueDay: e.dueDay,
      }),
    );
  const incomeItems = incomes.map(
    (i): ScheduleItem => ({
      ...recurring,
      id: i.id,
      label: i.name,
      kind: "income",
      accountId: i.depositAccountId ?? null,
      amountCents: i.amountCents,
      dueDay: i.dueDay,
      nextDue: i.nextDue ?? null,
    }),
  );
  const items = [...debtItems, ...incomeItems, ...expenseItems];

  const used = new Set(items.flatMap((i) => (i.accountId === null ? [] : [i.accountId])));
  const scheduleAccounts: ScheduleAccount[] = accounts
    .filter((a) => a.active && (a.type === "checking" || a.type === "savings") && used.has(a.id))
    .map((a) => ({
      id: a.id,
      name: a.name,
      balanceCents: a.balanceCents,
      asOf: a.balanceAsOf ?? isoAddDays(today, -1),
    }));

  const deposited = new Map<string, number>();
  for (const i of incomeItems) {
    if (i.accountId !== null) {
      deposited.set(i.accountId, (deposited.get(i.accountId) ?? 0) + i.amountCents);
    }
  }
  let fundingAccountId: string | null = null;
  let best = 0;
  for (const a of scheduleAccounts) {
    const total = deposited.get(a.id) ?? 0;
    if (total > best) {
      best = total;
      fundingAccountId = a.id;
    }
  }

  return { today, horizonDays, accounts: scheduleAccounts, items, fundingAccountId };
}
