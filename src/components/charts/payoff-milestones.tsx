"use client";

import { motion, useReducedMotion } from "motion/react";
import type { ReactElement } from "react";
import type { ForecastResult, PlanInput, YearMonth } from "@/engine";
import { monthLabel } from "@/lib/format";
import { formatCents } from "@/lib/money";
import { cn } from "@/lib/utils";

type Milestone = {
  id: string;
  month: YearMonth;
  name: string;
  verb: "paid off" | "ends";
  freedCents: number;
  /** Residual balance when the card misses its 0% window; null = on time. */
  missResidualCents: number | null;
};

/**
 * Motivational payoff ladder: every card payoff and loan ending in order,
 * with the payment it frees and the running cascade total — the snowball
 * you can point at. Terminal node celebrates the debt-free month.
 */
export function PayoffMilestones({
  plan,
  result,
}: {
  plan: PlanInput;
  result: ForecastResult;
}): ReactElement {
  const reduced = useReducedMotion();

  const cardsById = new Map(plan.cards.map((c) => [c.id, c]));
  const missByCard = new Map<string, number>();
  for (const a of result.alerts) {
    if (a.type === "promo-miss" && !missByCard.has(a.cardId)) {
      missByCard.set(a.cardId, a.residualCents);
    }
  }

  const cardMilestones: Milestone[] = result.cards.flatMap((summary) => {
    const card = cardsById.get(summary.cardId);
    if (!card || !summary.payoffMonth || card.balanceCents === 0) return [];
    return [
      {
        id: `card-${summary.cardId}`,
        month: summary.payoffMonth,
        name: card.name,
        verb: "paid off" as const,
        freedCents: card.plannedPaymentCents,
        missResidualCents: missByCard.get(summary.cardId) ?? null,
      },
    ];
  });

  // Loan endings ride along via the synthetic loan-end-* expense-change
  // events toPlan emits; their start month is when the cash is freed.
  const loanMilestones: Milestone[] = (plan.events ?? []).flatMap((e) => {
    if (e.kind !== "expense-change" || !e.id.startsWith("loan-end-")) return [];
    return [
      {
        id: e.id,
        month: e.startMonth,
        name: e.label.replace(/ ends$/, ""),
        verb: "ends" as const,
        freedCents: -e.amountCents,
        missResidualCents: null,
      },
    ];
  });

  const milestones = [...cardMilestones, ...loanMilestones].sort(
    (a, b) => a.month.localeCompare(b.month) || a.name.localeCompare(b.name),
  );

  if (milestones.length === 0 && !result.debtFreeMonth) {
    return (
      <div className="flex h-64 items-center justify-center text-center">
        <p className="text-sm text-muted-foreground">
          No payoffs within the plan horizon yet. Add cards or raise payments.
        </p>
      </div>
    );
  }

  const steps: (Milestone & { cumulativeCents: number })[] = [];
  for (const milestone of milestones) {
    const cumulativeCents = (steps.at(-1)?.cumulativeCents ?? 0) + milestone.freedCents;
    steps.push({ ...milestone, cumulativeCents });
  }

  const stepMotion = (index: number) =>
    reduced
      ? {}
      : {
          initial: { opacity: 0, y: 10 },
          whileInView: { opacity: 1, y: 0 },
          viewport: { once: true, amount: 0.4 },
          transition: {
            duration: 0.35,
            ease: "easeOut" as const,
            delay: Math.min(index, 8) * 0.06,
          },
        };

  return (
    <ol className="py-2">
      {steps.map((step, i) => {
        const last = i === steps.length - 1 && !result.debtFreeMonth;
        return (
          <motion.li key={step.id} className="flex gap-3" {...stepMotion(i)}>
            <span className="tnum w-20 shrink-0 pt-0.5 text-right text-xs text-muted-foreground">
              {monthLabel(step.month)}
            </span>
            <span aria-hidden className="flex w-3 shrink-0 flex-col items-center">
              <span
                className={cn(
                  "mt-1 size-2.5 shrink-0 rounded-full border-2 bg-card",
                  step.missResidualCents !== null ? "border-status-crit" : "border-primary",
                )}
              />
              {!last && <span className="w-px flex-1 bg-border" />}
            </span>
            <div className={cn("min-w-0 flex-1", last ? "pb-0" : "pb-6")}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-sm font-medium">{step.name}</span>
                <span className="text-sm text-muted-foreground">{step.verb}</span>
                <span className="tnum rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
                  +{formatCents(step.freedCents)}/mo freed
                </span>
                <span className="tnum rounded-full border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {formatCents(step.cumulativeCents)}/mo freed in total
                </span>
              </div>
              {step.missResidualCents !== null && (
                <p className="mt-1 text-xs font-medium text-status-crit">
                  misses 0% window with {formatCents(step.missResidualCents)} left at promo end
                </p>
              )}
            </div>
          </motion.li>
        );
      })}
      {result.debtFreeMonth && (
        <motion.li key="debt-free" className="flex gap-3" {...stepMotion(steps.length)}>
          <span className="tnum w-20 shrink-0 pt-1 text-right text-xs text-muted-foreground">
            {monthLabel(result.debtFreeMonth)}
          </span>
          <span aria-hidden className="flex w-3 shrink-0 flex-col items-center">
            <span className="mt-1 size-3 shrink-0 rounded-full border-2 border-primary bg-primary" />
          </span>
          <p className="min-w-0 flex-1 text-base font-semibold text-primary">
            All cards paid off
          </p>
        </motion.li>
      )}
    </ol>
  );
}
