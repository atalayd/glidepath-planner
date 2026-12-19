"use client";

import { ChartArea, ChartNoAxesGantt, Milestone } from "lucide-react";
import type { ReactElement } from "react";
import { ChartSwitcher, useChartChoice } from "@/components/charts/chart-switcher";
import { PayoffCascade } from "@/components/charts/payoff-cascade";
import { PayoffMilestones } from "@/components/charts/payoff-milestones";
import { InlineMoney, PayoffTimeline } from "@/components/charts/payoff-timeline";
import { useAppData } from "@/components/layout/app-shell";
import { Reveal } from "@/components/ui/reveal";
import type { ForecastResult, PlanInput } from "@/engine";
import { ymIndex } from "@/engine";
import { updateHousehold } from "@/lib/db";
import { formatCents } from "@/lib/money";

const TIMELINE_VIEWS = [
  {
    id: "gantt",
    label: "Gantt",
    icon: ChartNoAxesGantt,
    subtitle: "when a card is paid off, its payment moves to the next card",
  },
  {
    id: "cascade",
    label: "Payment flow",
    icon: ChartArea,
    subtitle: "each band is one card's monthly payment as it passes to the next card",
  },
  {
    id: "milestones",
    label: "Milestones",
    icon: Milestone,
    subtitle: "every payoff makes the next one faster",
  },
] as const;

/**
 * Live money-out summary under the timeline: every card payment (editable in
 * the gantt rows) plus extra (editable here) plus loans, summed against income.
 */
function OutgoingFooter({ plan }: { plan: PlanInput }): ReactElement {
  const { household, debts } = useAppData();
  const startIdx = ymIndex(plan.startMonth);
  const loansNow = debts
    .filter(
      (d) =>
        d.kind === "loan" &&
        d.active &&
        (!d.startMonth || ymIndex(d.startMonth) <= startIdx) &&
        (!d.endMonth || ymIndex(d.endMonth) >= startIdx),
    )
    .reduce((s, l) => s + l.paymentCents, 0);
  const cards = plan.cards.reduce((s, c) => s + c.plannedPaymentCents, 0);
  const extra = plan.extraMonthlyCents ?? 0;
  const debtOutgoing = cards + extra + loansNow;
  const cashExpenses = plan.expenseCents - loansNow;
  const totalOutgoing = debtOutgoing + cashExpenses;
  const leftover = plan.incomeCents - totalOutgoing;

  return (
    <div className="mt-4 space-y-1.5 border-t pt-3 text-xs text-muted-foreground">
      <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
        <span>
          Cards <strong className="tnum text-foreground">{formatCents(cards)}</strong>
        </span>
        <span className="flex items-baseline gap-1">
          + extra
          <InlineMoney
            cents={extra}
            label="extra toward debt each month"
            onSave={(next) => void updateHousehold(household.id, { extraMonthlyCents: next })}
            className="text-foreground"
          />
        </span>
        <span>
          + loans & fixed <strong className="tnum text-foreground">{formatCents(loansNow)}</strong>
        </span>
        <span className="ml-1">
          = <strong className="tnum text-sm text-foreground">{formatCents(debtOutgoing)}</strong>{" "}
          to debt each month
        </span>
      </div>
      <p className="tnum">
        + living expenses {formatCents(cashExpenses)} → {formatCents(totalOutgoing)}/mo total
        out of {formatCents(plan.incomeCents)} income ·{" "}
        <span className={leftover < 0 ? "font-medium text-status-crit" : "text-status-good"}>
          {formatCents(leftover)} left
        </span>
      </p>
    </div>
  );
}

/**
 * The dashboard's "Payoff timeline" section with a visualization switcher:
 * the gantt, the payment-cascade bands, and the milestone ladder.
 */
export function TimelinePanel({
  plan,
  result,
  onEditCard,
  ownerFilter = null,
}: {
  plan: PlanInput;
  result: ForecastResult;
  onEditCard: ((cardId: string) => void) | undefined;
  /** Applies to the gantt view only, matching the old dashboard behavior. */
  ownerFilter?: string | null;
}): ReactElement {
  const [viz, setViz] = useChartChoice("dash-timeline-viz", "gantt");
  const view = TIMELINE_VIEWS.find((v) => v.id === viz) ?? TIMELINE_VIEWS[0];

  return (
    <section className="rounded-2xl border bg-card p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">Payoff timeline</h2>
          <p className="mt-1 text-xs text-muted-foreground">{view.subtitle}</p>
        </div>
        <ChartSwitcher options={TIMELINE_VIEWS} value={view.id} onChange={setViz} />
      </div>
      <Reveal key={view.id}>
        {view.id === "gantt" && (
          <div className="overflow-x-auto">
            {/* From md the bars carry their balance label and need this width; below md the rows are compact. */}
            <div className="md:min-w-[580px]">
              <PayoffTimeline
                plan={plan}
                result={result}
                ownerFilter={ownerFilter}
                onEditCard={onEditCard}
              />
            </div>
          </div>
        )}
        {view.id === "cascade" && <PayoffCascade plan={plan} result={result} />}
        {view.id === "milestones" && <PayoffMilestones plan={plan} result={result} />}
      </Reveal>
      <OutgoingFooter plan={plan} />
    </section>
  );
}
