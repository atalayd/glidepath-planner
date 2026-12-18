"use client";

import { Check } from "lucide-react";
import { useMemo, useState, type ReactElement } from "react";
import type { ForecastResult, PlanInput } from "@/engine";
import { PayoffEventFeed } from "@/components/charts/freed-cash-chart";
import { OwnerChip } from "@/components/owner-chip";
import { Collapse } from "@/components/ui/collapsible-section";
import { Segmented } from "@/components/ui/segmented";
import { monthLabel } from "@/lib/format";
import { formatCents } from "@/lib/money";
import { buildPromoDeadlines, type PromoDeadline } from "@/lib/promo-deadlines";
import { cn } from "@/lib/utils";

type View = "deadlines" | "payoffs";

type PromoDeadlinesProps = {
  plan: PlanInput;
  result: ForecastResult;
  /** Show only this owner's cards when set. */
  ownerFilter: string | null;
  onEditCard: (cardId: string) => void;
  className?: string;
};

const VIEW_OPTIONS = [
  { value: "deadlines", label: "Deadlines" },
  { value: "payoffs", label: "Payoffs" },
] as const;

const VISIBLE = 6;

function monthsLeftLabel(monthsLeft: number): string {
  if (monthsLeft < 0) return "ended";
  if (monthsLeft === 0) return "this month";
  return monthsLeft === 1 ? "in 1 month" : `in ${monthsLeft} months`;
}

function StatusLine({ deadline }: { deadline: PromoDeadline }): ReactElement {
  if (deadline.status === "on-track") {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-status-good">
        <Check aria-hidden className="size-3.5" />
        on track
      </span>
    );
  }
  return (
    <span className="tnum text-xs text-status-crit">
      {deadline.status === "ended" ? "0% ended" : `short ${formatCents(deadline.residualCents)}`}
    </span>
  );
}

function DeadlineRow({
  deadline,
  onEditCard,
}: {
  deadline: PromoDeadline;
  onEditCard: (cardId: string) => void;
}): ReactElement {
  return (
    <li>
      <button
        type="button"
        onClick={() => onEditCard(deadline.cardId)}
        className="grid w-full grid-cols-[4rem_minmax(0,1fr)_auto] sm:grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-secondary/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-none"
      >
        <span className="leading-tight">
          <span className="block text-sm">{monthLabel(deadline.promoEndMonth)}</span>
          <span className="block text-xs text-muted-foreground">{monthsLeftLabel(deadline.monthsLeft)}</span>
        </span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="break-words text-sm">{deadline.cardName}</span>
          {deadline.label !== null && (
            <span className="truncate text-xs text-muted-foreground">{deadline.label}</span>
          )}
          <OwnerChip owner={deadline.owner} className="shrink-0" />
        </span>
        <span className="flex flex-col items-end leading-tight">
          <span className="tnum text-sm font-medium">{formatCents(deadline.balanceCents)}</span>
          <StatusLine deadline={deadline} />
        </span>
      </button>
    </li>
  );
}

export function PromoDeadlines({
  plan,
  result,
  ownerFilter,
  onEditCard,
  className,
}: PromoDeadlinesProps): ReactElement {
  const [view, setView] = useState<View>("deadlines");
  const [expanded, setExpanded] = useState(false);

  const deadlines = useMemo(
    () =>
      buildPromoDeadlines(plan, result).filter(
        (d) => ownerFilter === null || d.owner === ownerFilter,
      ),
    [plan, result, ownerFilter],
  );
  const head = deadlines.slice(0, VISIBLE);
  const rest = deadlines.slice(VISIBLE);

  return (
    <div className={cn("rounded-2xl border bg-card p-5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-medium">0% deadlines</h2>
        <Segmented options={VIEW_OPTIONS} value={view} onChange={setView} label="0% view" />
      </div>

      <div className="mt-3">
        {view === "payoffs" ? (
          <PayoffEventFeed plan={plan} result={result} limit={8} />
        ) : deadlines.length === 0 ? (
          <p className="text-sm text-muted-foreground">No 0% balances with a deadline.</p>
        ) : (
          <>
            <ul className="divide-y">
              {head.map((d) => (
                <DeadlineRow key={d.key} deadline={d} onEditCard={onEditCard} />
              ))}
            </ul>
            {rest.length > 0 && (
              <>
                <Collapse open={expanded}>
                  <ul className="divide-y border-t">
                    {rest.map((d) => (
                      <DeadlineRow key={d.key} deadline={d} onEditCard={onEditCard} />
                    ))}
                  </ul>
                </Collapse>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpanded((v) => !v)}
                  className="mt-2 rounded px-2 text-xs text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {expanded ? "Show fewer" : `Show all ${deadlines.length}`}
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
