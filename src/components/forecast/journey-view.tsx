"use client";

import { Sparkles } from "lucide-react";
import Link from "next/link";
import type { ReactElement, ReactNode } from "react";
import { JourneyChart } from "@/components/forecast/journey-chart";
import { JourneyTimeline, type Milestone } from "@/components/forecast/journey-timeline";
import { Button } from "@/components/ui/button";
import { CountUp, Reveal } from "@/components/ui/reveal";
import type { ForecastResult, PlanInput } from "@/engine";
import { ymFromIndex, ymIndex } from "@/engine";
import { monthLabel, monthsBetween } from "@/lib/format";
import { formatCents, formatCentsWhole } from "@/lib/money";
import { cn } from "@/lib/utils";

const MILESTONE_ORDER: Record<Milestone["kind"], number> = {
  payoff: 0,
  "promo-miss": 1,
  "promo-ok": 2,
  "loan-end": 3,
  event: 4,
};

/**
 * Every story beat the plan produces: card payoffs, 0% windows closing (kept
 * or missed), loan payments ending, and planned events starting. Sorted by
 * month, then by narrative weight within a month.
 */
function buildMilestones(plan: PlanInput, result: ForecastResult): Milestone[] {
  const cardById = new Map(plan.cards.map((c) => [c.id, c]));
  const milestones: Milestone[] = [];

  for (const summary of result.cards) {
    const card = cardById.get(summary.cardId);
    if (!card || card.balanceCents === 0) continue;
    if (summary.payoffMonth) {
      milestones.push({
        kind: "payoff",
        month: summary.payoffMonth,
        cardName: card.name,
        freesCents: card.plannedPaymentCents,
      });
    }
    // A window that closes strictly after the payoff earns a quiet checkmark;
    // paying off in the window's final month is already told by the payoff beat.
    if (
      card.promoEndMonth &&
      summary.paidBeforePromoEnd === true &&
      summary.payoffMonth &&
      summary.payoffMonth < card.promoEndMonth
    ) {
      milestones.push({ kind: "promo-ok", month: card.promoEndMonth, cardName: card.name });
    }
  }

  for (const alert of result.alerts) {
    if (alert.type !== "promo-miss") continue;
    const card = cardById.get(alert.cardId);
    if (!card) continue;
    const month = alert.lotId
      ? (card.lots ?? []).find((l) => l.id === alert.lotId)?.promoEndMonth
      : card.promoEndMonth;
    if (!month) continue;
    milestones.push({
      kind: "promo-miss",
      month,
      label: alert.lotLabel ? `${card.name} · ${alert.lotLabel}` : card.name,
      residualCents: alert.residualCents,
      requiredCents: alert.requiredPaymentCents,
    });
  }

  for (const event of plan.events ?? []) {
    if (event.kind === "expense-change" && event.id.startsWith("loan-end-")) {
      milestones.push({
        kind: "loan-end",
        month: event.startMonth,
        label: event.label,
        freesCents: -event.amountCents,
      });
    } else {
      milestones.push({ kind: "event", month: event.startMonth, label: event.label });
    }
  }

  return milestones.sort(
    (a, b) => a.month.localeCompare(b.month) || MILESTONE_ORDER[a.kind] - MILESTONE_ORDER[b.kind],
  );
}

function Kpi({
  label,
  value,
  hint,
  hero = false,
}: {
  label: string;
  value: ReactNode;
  hint: string;
  hero?: boolean;
}): ReactElement {
  return (
    <div
      className={cn(
        "h-full rounded-2xl border bg-card p-5",
        hero && "border-primary/30 bg-primary/[0.06]",
      )}
    >
      <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
      <div
        className={cn(
          "tnum mt-1.5 truncate text-2xl font-semibold tracking-tight",
          hero && "text-primary",
        )}
      >
        {value}
      </div>
      <p className="mt-1 truncate text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

/** The forecast's primary view: KPI strip, hero descent chart, and the journey timeline. */
export function JourneyView({
  plan,
  result,
}: {
  plan: PlanInput;
  result: ForecastResult;
}): ReactElement {
  const activeCards = plan.cards.filter((c) => c.balanceCents > 0);

  if (activeCards.length === 0) {
    return (
      <div className="flex min-h-72 flex-col items-center justify-center gap-4 rounded-2xl border bg-card px-6 py-16 text-center">
        <Sparkles className="size-8 text-primary" />
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Nothing left to pay down</h2>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            No active cards carry a balance. Add a card and the journey to debt-free maps itself
            out here.
          </p>
        </div>
        <Button nativeButton={false} render={<Link href="/debts" />}>
          Add a card
        </Button>
      </div>
    );
  }

  const milestones = buildMilestones(plan, result);
  const debtFree = result.debtFreeMonth;
  const debtFreeIn = debtFree ? monthsBetween(plan.startMonth, debtFree) : null;
  const totalDebt = activeCards.reduce((s, c) => s + c.balanceCents, 0);
  const nextPayoff = milestones.find(
    (m): m is Extract<Milestone, { kind: "payoff" }> => m.kind === "payoff",
  );
  const cascadeCents = result.months[result.months.length - 1]?.recurringFreedCents ?? 0;
  // The story ends at debt-free; later events no longer belong to this journey.
  const journeyMilestones = debtFree ? milestones.filter((m) => m.month <= debtFree) : milestones;

  return (
    <div className="min-w-0 space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Reveal className="h-full">
          <Kpi
            hero
            label="Debt-free date"
            value={
              debtFree ? (
                <CountUp value={ymIndex(debtFree)} format={(v) => monthLabel(ymFromIndex(v))} />
              ) : (
                "—"
              )
            }
            hint={
              debtFreeIn !== null
                ? `in ${debtFreeIn} month${debtFreeIn === 1 ? "" : "s"}`
                : "not within the plan horizon"
            }
          />
        </Reveal>
        <Reveal delay={0.06} className="h-full">
          <Kpi
            label="Card debt remaining"
            value={<CountUp value={totalDebt} format={formatCentsWhole} />}
            hint={`across ${activeCards.length} card${activeCards.length === 1 ? "" : "s"}`}
          />
        </Reveal>
        <Reveal delay={0.12} className="h-full">
          <Kpi
            label="Next payoff"
            value={
              nextPayoff ? (
                <CountUp value={ymIndex(nextPayoff.month)} format={() => nextPayoff.cardName} />
              ) : (
                "—"
              )
            }
            hint={
              nextPayoff
                ? `${monthLabel(nextPayoff.month)} · frees ${formatCents(nextPayoff.freesCents)}/mo`
                : "no payoff within the horizon"
            }
          />
        </Reveal>
        <Reveal delay={0.18} className="h-full">
          <Kpi
            label="Cascade at the end"
            value={<CountUp value={cascadeCents} format={(v) => `${formatCents(v)}/mo`} />}
            hint="planned payments freed by the finish line"
          />
        </Reveal>
      </div>

      <Reveal delay={0.12}>
        <section className="rounded-2xl border bg-card p-5">
          <div className="mb-3">
            <h2 className="font-medium">The descent</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              total card balance gliding to zero — every payoff bends the curve
            </p>
          </div>
          <JourneyChart result={result} milestones={milestones} />
        </section>
      </Reveal>

      <Reveal delay={0.2}>
        <section className="rounded-2xl border bg-card p-5">
          <div className="mb-5">
            <h2 className="font-medium">The journey</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              every month where something changes, start to finish
            </p>
          </div>
          <JourneyTimeline
            milestones={journeyMilestones}
            debtFreeMonth={debtFree}
            cascadeCents={cascadeCents}
          />
        </section>
      </Reveal>
    </div>
  );
}
