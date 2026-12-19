import type { ForecastResult, PlanInput } from "@/engine";
import { ymIndex } from "@/engine";
import type { Account, Debt, Household, PlannedEvent, Tag } from "@/lib/schemas";

const dollars = (cents: number): number => Math.round(cents) / 100;

/**
 * Compact JSON snapshot of the household for the AI assistant. Dollars, not
 * cents; capped series; only what a question could plausibly need.
 */
export function buildAiContext(
  plan: PlanInput,
  result: ForecastResult,
  accounts: Account[],
  planned: PlannedEvent[],
  tags: Tag[],
  debts: Debt[],
  household: Household,
): object {
  const tagName = new Map(tags.map((t) => [t.id, t.name]));
  const summaries = new Map(result.cards.map((c) => [c.cardId, c]));
  const cardName = new Map(plan.cards.map((c) => [c.id, c.name]));
  const startIdx = ymIndex(plan.startMonth);
  const loans = debts.filter((d) => d.kind === "loan" && d.active);
  const loansNowCents = loans
    .filter(
      (l) =>
        (!l.startMonth || ymIndex(l.startMonth) <= startIdx) &&
        (!l.endMonth || ymIndex(l.endMonth) >= startIdx),
    )
    .reduce((s, l) => s + l.paymentCents, 0);

  return {
    startMonth: plan.startMonth,
    monthlyIncome: dollars(plan.incomeCents),
    monthlyCashExpenses: dollars(plan.expenseCents - loansNowCents),
    monthlyLoanPayments: dollars(loansNowCents),
    strategy: plan.strategy,
    extraMonthly: dollars(plan.extraMonthlyCents ?? 0),
    cardPayoffMonth: result.debtFreeMonth,
    householdNotes: household.aiNotes ?? null,
    loans: loans.map((l) => ({
      name: l.name,
      owner: l.owner,
      balance: dollars(l.balanceCents),
      monthlyPayment: dollars(l.paymentCents),
      aprPercent: l.apr,
      firstPayment: l.startMonth ?? null,
      lastPayment: l.endMonth ?? null,
    })),
    cards: plan.cards.map((c) => {
      const s = summaries.get(c.id);
      return {
        name: c.name,
        owner: c.owner,
        balance: dollars(c.balanceCents),
        monthlyPayment: dollars(c.plannedPaymentCents),
        creditLimit: c.limitCents > 0 ? dollars(c.limitCents) : null,
        promoEnds: c.promoEndMonth,
        projectedPayoff: s?.payoffMonth ?? null,
        clearsPromoOnTime: s?.paidBeforePromoEnd ?? null,
        lots: (c.lots ?? []).map((l) => ({
          label: l.label,
          principal: dollars(l.principalCents),
          promoEnds: l.promoEndMonth,
        })),
      };
    }),
    alerts: result.alerts.map((a) =>
      a.type === "negative-cash-flow"
        ? { type: a.type, monthlyShortfall: dollars(a.monthlyShortfallCents), month: a.month }
        : {
            type: a.type,
            card: cardName.get(a.cardId) ?? a.cardId,
            lot: a.type === "promo-miss" ? (a.lotLabel ?? null) : null,
            residual: a.type === "promo-miss" ? dollars(a.residualCents) : null,
            requiredMonthlyPayment:
              a.requiredPaymentCents === null ? null : dollars(a.requiredPaymentCents),
          },
    ),
    next12Months: result.months.slice(0, 12).map((m) => ({
      month: m.month,
      totalDebt: dollars(m.totalBalanceCents),
      paid: dollars(m.paymentsCents),
      freedRecurring: dollars(m.recurringFreedCents),
      netCashFlow: dollars(m.netCashFlowCents),
    })),
    plannedEvents: planned.map((e) => ({
      label: e.label,
      kind: e.kind,
      month: e.startMonth,
      amount: dollars(e.amountCents),
      enabled: e.enabled,
      tags: e.tagIds.map((id) => tagName.get(id) ?? id),
    })),
    accounts: accounts
      .filter((a) => a.active)
      .map((a) => ({ name: a.name, type: a.type, owner: a.owner, balance: dollars(a.balanceCents) })),
  };
}
