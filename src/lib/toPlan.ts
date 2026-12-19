import type { EventInput, PlanInput, YearMonth } from "@/engine";
import { ymAdd, ymIndex } from "@/engine";
import type { Debt, Expense, Household, Income, PlannedEvent } from "@/lib/schemas";

function toEvent(e: PlannedEvent): EventInput | null {
  const base = { id: e.id, label: e.label, startMonth: e.startMonth };
  switch (e.kind) {
    case "purchase":
      if (!e.targetDebtId) return null;
      return {
        ...base,
        kind: "purchase",
        amountCents: e.amountCents,
        targetCardId: e.targetDebtId,
        promoMonths: e.promoMonths,
      };
    case "new-card":
      return {
        ...base,
        kind: "new-card",
        amountCents: e.amountCents,
        promoMonths: e.promoMonths,
        plannedPaymentCents: e.paymentCents ?? 0,
      };
    case "new-loan":
      if (e.termMonths === null) return null;
      return {
        ...base,
        kind: "new-loan",
        amountCents: e.amountCents,
        termMonths: e.termMonths,
        aprBps: e.aprBps ?? 0,
      };
    case "extra-payment":
      return { ...base, kind: "extra-payment", amountCents: e.amountCents };
    case "expense-change":
      return { ...base, kind: "expense-change", amountCents: e.amountCents };
    case "income-change":
      return { ...base, kind: "income-change", amountCents: e.amountCents };
  }
}

/**
 * Maps Firestore data to the engine's input. Money rules:
 * - loans are fixed cash expenses to the engine (no promo, no waterfall role)
 * - expenses paid from a credit card are not cash outflow (no double counting;
 *   card spending beyond planned events is out of scope)
 * - only enabled planned events reach the simulator
 */
export function toPlan(
  startMonth: YearMonth,
  household: Household,
  debts: Debt[],
  incomes: Income[],
  expenses: Expense[],
  planned: PlannedEvent[] = [],
): PlanInput {
  const cards = debts.filter((d) => d.kind === "card" && d.active);
  const startIdx = ymIndex(startMonth);
  // Loans with payment windows: already-ended loans drop out entirely;
  // future starts and ends become expense-change events so the monthly
  // schedule (and the freed cash when a loan finishes) is exact.
  const loans = debts.filter(
    (d) =>
      d.kind === "loan" &&
      d.active &&
      (!d.endMonth || ymIndex(d.endMonth) >= startIdx),
  );
  const activeNow = loans.filter((l) => !l.startMonth || ymIndex(l.startMonth) <= startIdx);
  const loanEvents: EventInput[] = loans.flatMap((l) => {
    const events: EventInput[] = [];
    if (l.startMonth && ymIndex(l.startMonth) > startIdx) {
      events.push({
        kind: "expense-change",
        id: `loan-start-${l.id}`,
        label: `${l.name} starts`,
        startMonth: l.startMonth,
        amountCents: l.paymentCents,
      });
    }
    if (l.endMonth) {
      events.push({
        kind: "expense-change",
        id: `loan-end-${l.id}`,
        label: `${l.name} ends`,
        startMonth: ymAdd(l.endMonth, 1),
        amountCents: -l.paymentCents,
      });
    }
    return events;
  });

  const plan: PlanInput = {
    startMonth,
    incomeCents: incomes.reduce((sum, i) => sum + i.amountCents, 0),
    expenseCents:
      expenses
        .filter((e) => e.paidFrom !== "card")
        .reduce((sum, e) => sum + e.amountCents, 0) +
      activeNow.reduce((sum, l) => sum + l.paymentCents, 0),
    cards: cards.map((c) => ({
      id: c.id,
      name: c.name,
      owner: c.owner,
      limitCents: c.limitCents,
      balanceCents: c.balanceCents,
      startMonth: c.startMonth ?? undefined,
      promoEndMonth: c.promoEndMonth,
      plannedPaymentCents: c.paymentCents,
      ...(c.lots && c.lots.length > 0
        ? {
            lots: c.lots.map((lot) => ({
              id: lot.id,
              label: lot.label,
              principalCents: lot.principalCents,
              promoEndMonth: lot.promoEndMonth,
            })),
          }
        : {}),
    })),
    strategy: household.strategy,
    extraMonthlyCents: household.extraMonthlyCents,
    events: [
      ...loanEvents,
      ...planned
        .filter((e) => e.enabled)
        // a purchase whose card was deleted or deactivated has nothing to land on
        .filter((e) => e.kind !== "purchase" || cards.some((c) => c.id === e.targetDebtId))
        .flatMap((e) => {
          const mapped = toEvent(e);
          return mapped ? [mapped] : [];
        }),
    ],
  };
  if (household.strategy === "manual") plan.manualPriority = household.manualPriority;
  return plan;
}

/** The engine's absolute start month, derived from the wall clock at the UI edge. */
export function currentYearMonth(now: Date = new Date()): YearMonth {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}
