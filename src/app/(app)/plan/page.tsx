"use client";

import { Plus, Target } from "lucide-react";
import { useMemo, useState } from "react";
import { EventRow, missCount } from "@/components/plan/event-row";
import { EventSheet } from "@/components/plan/event-sheet";
import { useAppData } from "@/components/layout/app-shell";
import { StatTile } from "@/components/stat-tile";
import { AnimatedMonth } from "@/components/ui/animated-number";
import { TagChip } from "@/components/tags/tag-chip";
import { Button } from "@/components/ui/button";
import { useForecast } from "@/hooks/useForecast";
import { simulate, type ForecastResult } from "@/engine";
import { updateItem } from "@/lib/db";
import { monthsBetween } from "@/lib/format";
import { formatCents } from "@/lib/money";
import type { PlannedEvent } from "@/lib/schemas";

export default function PlanPage() {
  const { household, debts, tags, planned } = useAppData();
  const { plan, result } = useForecast();
  const [editing, setEditing] = useState<PlannedEvent | null>(null);
  const [open, setOpen] = useState(false);

  const withoutEvents = useMemo(() => simulate({ ...plan, events: [] }), [plan]);

  const events = useMemo(
    () => [...planned].sort((a, b) => a.startMonth.localeCompare(b.startMonth)),
    [planned],
  );

  const projects = useMemo(() => {
    const totals = new Map<string, { cents: number; count: number }>();
    const bump = (tagId: string, cents: number) => {
      const t = totals.get(tagId) ?? { cents: 0, count: 0 };
      totals.set(tagId, { cents: t.cents + cents, count: t.count + 1 });
    };
    for (const e of planned) {
      if (!e.enabled || e.kind === "income-change" || e.kind === "expense-change") continue;
      for (const tagId of e.tagIds) bump(tagId, e.amountCents);
    }
    for (const d of debts) {
      for (const lot of d.lots ?? []) {
        for (const tagId of lot.tagIds) bump(tagId, lot.principalCents);
      }
    }
    return tags
      .flatMap((tag) => {
        const t = totals.get(tag.id);
        return t ? [{ tag, ...t }] : [];
      })
      .sort((a, b) => b.cents - a.cents);
  }, [planned, debts, tags]);

  // The engine calls a plan with no card balance paid off in its first month; show no date for that.
  const hasCardDebt = (r: ForecastResult): boolean => r.months.some((m) => m.paymentsCents > 0);
  const withPlanMonth = hasCardDebt(result) ? result.debtFreeMonth : null;
  const withoutMonth = hasCardDebt(withoutEvents) ? withoutEvents.debtFreeMonth : null;
  const planMisses = missCount(result);
  const baseMisses = missCount(withoutEvents);
  const deltaMonths =
    withPlanMonth && withoutMonth ? monthsBetween(withoutMonth, withPlanMonth) : 0;

  const edit = (event: PlannedEvent | null) => {
    setEditing(event);
    setOpen(true);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Plan</h1>
          <p className="text-sm text-muted-foreground">
            Try a purchase, a new card or a loan and see the effect before it happens.
          </p>
        </div>
        <Button onClick={() => edit(null)}>
          <Plus data-icon="inline-start" /> Plan something
        </Button>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile
          label="Card payoff with plan"
          value={withPlanMonth ? <AnimatedMonth month={withPlanMonth} /> : "—"}
          hint={
            !hasCardDebt(result)
              ? "no card balances to pay off"
              : deltaMonths !== 0
                ? `${Math.abs(deltaMonths)} mo ${deltaMonths > 0 ? "later" : "sooner"} than without`
                : "same as without planned events"
          }
          hero
        />
        <StatTile
          label="Without planned events"
          value={withoutMonth ? <AnimatedMonth month={withoutMonth} /> : "—"}
        />
        <StatTile
          label="0% windows missed"
          value={String(planMisses)}
          hint={planMisses !== baseMisses ? `was ${baseMisses} without the plan` : undefined}
        />
      </div>

      {events.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed p-12 text-center">
          <Target className="size-8 text-primary" />
          <p className="text-sm text-muted-foreground">
            Nothing planned yet. Add that AC unit, the renovation financing, or a
            loan you&apos;re considering, and see what it does to your card payoff date.
          </p>
          <Button variant="outline" onClick={() => edit(null)}>
            Plan something
          </Button>
        </div>
      ) : (
        <section className="space-y-2">
          {events.map((event) => (
            <EventRow
              key={event.id}
              event={event}
              tags={tags}
              plan={plan}
              result={result}
              onToggle={(enabled) =>
                void updateItem(household.id, "planned", event.id, { enabled })
              }
              onEdit={() => edit(event)}
            />
          ))}
        </section>
      )}

      {projects.length > 0 && (
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="mb-1 font-medium">Projects</h2>
          <p className="mb-3 text-xs text-muted-foreground">
            what each tag costs across cards, purchases and planned events
          </p>
          <ul className="space-y-1.5">
            {projects.map(({ tag, cents, count }) => (
              <li key={tag.id} className="flex items-center gap-3 text-sm">
                <TagChip tag={tag} />
                <span className="text-xs text-muted-foreground">
                  {count} item{count > 1 ? "s" : ""}
                </span>
                <span className="tnum ml-auto font-semibold">{formatCents(cents)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <EventSheet
        householdId={household.id}
        tags={tags}
        debts={debts}
        event={editing}
        open={open}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}
