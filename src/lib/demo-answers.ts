import { simulate, ymIndex, type ForecastResult, type PlanInput } from "@/engine";
import type { ChartSpec } from "@/components/ai/ai-chart";
import { monthLabel, monthLabelShort, monthsBetween } from "@/lib/format";
import { formatCents } from "@/lib/money";
import type { Debt } from "@/lib/schemas";

// The demo has no AI key, so the assistant answers a few set questions with
// plain arithmetic on the same forecast the rest of the app shows.
export const DEMO_QUESTIONS = [
  { id: "risk", text: "Which 0% deadlines are at risk, and what would fix them?" },
  { id: "extra", text: "What if we put $500 more toward the cards each month?" },
  { id: "order", text: "When does each card get paid off?" },
  { id: "summary", text: "Sum up our month in plain numbers." },
] as const;

export type DemoQuestionId = (typeof DEMO_QUESTIONS)[number]["id"];

const EXTRA_CENTS = 500_00;

const chart = (spec: ChartSpec): string => "```chart\n" + JSON.stringify(spec) + "\n```";
const dollars = (cents: number): number => Math.round(cents) / 100;
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Loan payments due in the plan's first month, as the dashboard footer counts them. */
export function loanPaymentsNow(debts: Debt[], startMonth: string): number {
  const start = ymIndex(startMonth);
  return debts
    .filter(
      (d) =>
        d.kind === "loan" &&
        d.active &&
        (!d.startMonth || ymIndex(d.startMonth) <= start) &&
        (!d.endMonth || ymIndex(d.endMonth) >= start),
    )
    .reduce((sum, d) => sum + d.paymentCents, 0);
}

function missedWindows(result: ForecastResult): number {
  return result.alerts.filter((a) => a.type === "promo-miss").length;
}

function riskAnswer(plan: PlanInput, result: ForecastResult): string {
  const cards = new Map(plan.cards.map((c) => [c.id, c]));
  const misses = result.alerts.flatMap((a) => (a.type === "promo-miss" ? [a] : []));
  if (misses.length === 0) {
    const next = plan.cards
      .filter((c) => c.promoEndMonth !== null && c.balanceCents > 0)
      .sort((a, b) => (a.promoEndMonth ?? "").localeCompare(b.promoEndMonth ?? ""))[0];
    return next
      ? `None. Every card clears its 0% window at the current payments. The closest deadline is ${next.name} in ${monthLabel(next.promoEndMonth ?? "")}.`
      : "None. No card has a 0% deadline coming up.";
  }

  const lines = misses.map((miss) => {
    const card = cards.get(miss.cardId);
    const name = miss.lotLabel ? `${card?.name ?? "A card"} (${miss.lotLabel})` : (card?.name ?? "A card");
    const ends = card?.promoEndMonth ? ` when its 0% rate ends in ${monthLabel(card.promoEndMonth)}` : "";
    const now = card ? `At ${formatCents(card.plannedPaymentCents)} a month, ` : "";
    const fix =
      miss.requiredPaymentCents === null
        ? "Its 0% window has already closed, so paying it down first saves the most interest."
        : `Paying **${formatCents(miss.requiredPaymentCents)} a month** from now on clears it in time.`;
    return `${name} is the one to watch. ${now}${formatCents(miss.residualCents)} would still be on it${ends}. ${fix}`;
  });
  const safe = plan.cards.filter((c) => c.balanceCents > 0).length - new Set(misses.map((m) => m.cardId)).size;
  if (safe > 0) lines.push(`The other ${plural(safe, "card")} clear their 0% windows at the current payments.`);
  return lines.join("\n\n");
}

function extraAnswer(plan: PlanInput, result: ForecastResult): string {
  const withExtra = simulate({ ...plan, extraMonthlyCents: (plan.extraMonthlyCents ?? 0) + EXTRA_CENTS });
  const before = result.debtFreeMonth;
  const after = withExtra.debtFreeMonth;
  const lines: string[] = [];

  if (before && after) {
    const saved = monthsBetween(after, before);
    lines.push(
      saved > 0
        ? `The last card would be paid off in **${monthLabel(after)}** instead of ${monthLabel(before)}, ${plural(saved, "month")} sooner.`
        : `The last card would still be paid off in ${monthLabel(after)}. The extra mostly goes to cards that were already on track.`,
    );
  } else if (after) {
    lines.push(`All cards would be paid off by **${monthLabel(after)}**.`);
  }

  const missesBefore = missedWindows(result);
  const missesAfter = missedWindows(withExtra);
  if (missesBefore !== missesAfter) {
    lines.push(`Missed 0% windows go from ${missesBefore} to ${missesAfter}.`);
  }

  const cardPayments = plan.cards.reduce((sum, c) => sum + c.plannedPaymentCents, 0);
  const leftover = plan.incomeCents - plan.expenseCents - cardPayments - (plan.extraMonthlyCents ?? 0);
  lines.push(
    leftover >= EXTRA_CENTS
      ? `You have ${formatCents(leftover)} left after bills and card payments each month, so $500 fits.`
      : `You have ${formatCents(Math.max(0, leftover))} left after bills and card payments each month, so part of the $500 would have to come from savings.`,
  );

  const months = withExtra.months.slice(0, 24);
  if (months.length >= 2) {
    lines.push(
      chart({
        type: "line",
        title: "Total card balance with $500 more a month",
        unit: "$",
        points: months.map((m) => ({ label: monthLabelShort(m.month), value: dollars(m.totalBalanceCents) })),
      }),
    );
  }
  return lines.join("\n\n");
}

function orderAnswer(plan: PlanInput, result: ForecastResult): string {
  const names = new Map(plan.cards.map((c) => [c.id, c.name]));
  const paid = result.cards
    .filter((c) => c.payoffMonth !== null && (plan.cards.find((p) => p.id === c.cardId)?.balanceCents ?? 0) > 0)
    .sort((a, b) => (a.payoffMonth ?? "").localeCompare(b.payoffMonth ?? ""));
  if (paid.length === 0) return "No card reaches a zero balance within the plan horizon at the current payments.";

  const lines = [
    "At the current payments:",
    paid.map((c) => `${names.get(c.cardId) ?? "Card"}: ${monthLabel(c.payoffMonth ?? "")}`).join("\n"),
    "Each time a card is paid off, its payment moves to the next card in line, so the later cards speed up.",
  ];
  if (paid.length >= 2) {
    lines.push(
      chart({
        type: "bar",
        title: "Months until each card is paid off",
        points: paid.map((c) => ({
          label: names.get(c.cardId) ?? "Card",
          value: monthsBetween(plan.startMonth, c.payoffMonth ?? plan.startMonth),
        })),
      }),
    );
  }
  return lines.join("\n\n");
}

function summaryAnswer(plan: PlanInput, result: ForecastResult, loanCents: number): string {
  const cardPayments = plan.cards.reduce((sum, c) => sum + c.plannedPaymentCents, 0);
  const extra = plan.extraMonthlyCents ?? 0;
  const living = plan.expenseCents - loanCents;
  const leftover = plan.incomeCents - plan.expenseCents - cardPayments - extra;
  const owed = plan.cards.reduce((sum, c) => sum + c.balanceCents, 0);

  const lines = [
    `${formatCents(plan.incomeCents)} comes in each month. Living costs take ${formatCents(living)}, card payments ${formatCents(cardPayments + extra)} and loan payments ${formatCents(loanCents)}. That leaves **${formatCents(leftover)}** a month.`,
    result.debtFreeMonth
      ? `The cards owe ${formatCents(owed)} in total. At this pace the last one is paid off in ${monthLabel(result.debtFreeMonth)}.`
      : `The cards owe ${formatCents(owed)} in total, and at this pace they are not paid off within the plan horizon.`,
  ];
  const misses = missedWindows(result);
  if (misses > 0) lines.push(`${plural(misses, "card")} would miss a 0% deadline. Ask about deadlines at risk to see the fix.`);

  const slices = [
    { label: "Living costs", value: dollars(living) },
    { label: "Card payments", value: dollars(cardPayments + extra) },
    { label: "Loans", value: dollars(loanCents) },
    { label: "Left over", value: dollars(leftover) },
  ].filter((s) => s.value > 0);
  if (slices.length >= 2) {
    lines.push(chart({ type: "donut", title: "Where each month's income goes", unit: "$", points: slices }));
  }
  return lines.join("\n\n");
}

export function demoAnswer(
  id: DemoQuestionId,
  plan: PlanInput,
  result: ForecastResult,
  loanCents: number,
): string {
  switch (id) {
    case "risk":
      return riskAnswer(plan, result);
    case "extra":
      return extraAnswer(plan, result);
    case "order":
      return orderAnswer(plan, result);
    case "summary":
      return summaryAnswer(plan, result, loanCents);
  }
}
