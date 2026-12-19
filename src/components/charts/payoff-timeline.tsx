"use client";

import { Pencil } from "lucide-react";
import { useRef, useState } from "react";
import type { Alert, CardSummary, ForecastResult, PlanInput, YearMonth } from "@/engine";
import { ymAdd, ymFromIndex, ymIndex } from "@/engine";
import { useAppData } from "@/components/layout/app-shell";
import { OwnerChip } from "@/components/owner-chip";
import { updateItem } from "@/lib/db";
import { formatCents, formatCentsWhole, parseDollarsToCents } from "@/lib/money";
import { monthLabel, monthLabelShort, monthsBetween } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Click-to-edit money value; commits on Enter/blur, Escape cancels. */
export function InlineMoney({
  cents,
  label,
  onSave,
  className,
}: {
  cents: number;
  label: string;
  onSave: (cents: number) => void;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const finished = useRef(false);

  const openEditor = () => {
    finished.current = false;
    setText((cents / 100).toFixed(2));
    setEditing(true);
  };
  const commit = () => {
    if (finished.current) return;
    finished.current = true;
    setEditing(false);
    const next = parseDollarsToCents(text);
    if (next !== null && next !== cents) onSave(next);
  };
  const cancel = () => {
    finished.current = true;
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        autoFocus
        inputMode="decimal"
        aria-label={label}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") cancel();
        }}
        className="tnum h-6 w-20 rounded-md border border-input bg-transparent px-1.5 text-right text-xs outline-none focus-visible:border-ring"
      />
    );
  }
  return (
    <button
      type="button"
      aria-label={`Edit ${label}`}
      title={`Edit ${label}`}
      onClick={openEditor}
      className={cn(
        "tnum rounded px-1 py-0.5 text-xs font-medium underline decoration-muted-foreground/50 decoration-dotted underline-offset-2 transition-colors hover:bg-secondary",
        className,
      )}
    >
      {formatCents(cents)}
    </button>
  );
}

type LotMarker = {
  lotId: string;
  label: string;
  promoEndMonth: YearMonth;
  crit: boolean;
};

type Row = {
  id: string;
  name: string;
  owner: string;
  balanceCents: number;
  paymentCents: number;
  payoffMonth: YearMonth | null;
  promoEndMonth: YearMonth | null;
  /** Per-lot promo deadlines; non-empty replaces the card-level diamond. */
  lots: LotMarker[];
  status: "good" | "warn" | "crit" | "none";
  missChip: string | null;
};

function statusOf(
  summary: CardSummary | undefined,
  promoEndMonth: YearMonth | null,
): Row["status"] {
  if (!promoEndMonth || !summary) return "none";
  if (summary.paidBeforePromoEnd === false) return "crit";
  const payoff = summary.payoffMonth;
  if (payoff && monthsBetween(payoff, promoEndMonth) <= 2) return "warn";
  return "good";
}

const MIN_TICK_GAP_MONTHS = 3;

const BAR: Record<Row["status"], string> = {
  good: "bg-status-good/80",
  warn: "bg-status-warn/80",
  crit: "bg-status-crit/80",
  none: "bg-muted-foreground/50",
};

/**
 * Gantt-style payoff timeline: one row per card, bar from today to projected
 * payoff, diamond at the 0% promo deadline. Status color is promo urgency.
 */
export function PayoffTimeline({
  plan,
  result,
  ownerFilter,
  onEditCard,
}: {
  plan: PlanInput;
  result: ForecastResult;
  ownerFilter: string | null;
  /** Renders a per-row edit affordance when provided. */
  onEditCard?: ((cardId: string) => void) | undefined;
}) {
  const { household } = useAppData();
  const summaries = new Map(result.cards.map((c) => [c.cardId, c]));
  const alerts = new Map<string, Alert>(
    result.alerts.flatMap((a) => (a.type === "negative-cash-flow" ? [] : [[a.cardId, a]])),
  );

  const rows: Row[] = plan.cards
    .filter((c) => c.balanceCents > 0)
    .filter((c) => !ownerFilter || c.owner === ownerFilter)
    .map((c) => {
      const summary = summaries.get(c.id);
      const alert = alerts.get(c.id);
      const required =
        alert && alert.type !== "negative-cash-flow" ? alert.requiredPaymentCents : null;
      const lotSummaries = new Map((summary?.lots ?? []).map((l) => [l.lotId, l]));
      const lots: LotMarker[] = (c.lots ?? []).flatMap((lot) =>
        lot.promoEndMonth
          ? [
              {
                lotId: lot.id,
                label: lot.label,
                promoEndMonth: lot.promoEndMonth,
                crit: lotSummaries.get(lot.id)?.paidBeforePromoEnd === false,
              },
            ]
          : [],
      );
      return {
        id: c.id,
        name: c.name,
        owner: c.owner,
        balanceCents: c.balanceCents,
        paymentCents: c.plannedPaymentCents,
        payoffMonth: summary?.payoffMonth ?? null,
        promoEndMonth: c.promoEndMonth,
        lots,
        status: statusOf(summary, c.promoEndMonth),
        missChip:
          alert === undefined
            ? null
            : required !== null
              ? `needs ${formatCents(required)}/mo`
              : "off track",
      };
    })
    .sort((a, b) => {
      const pa = a.payoffMonth ? ymIndex(a.payoffMonth) : Number.MAX_SAFE_INTEGER;
      const pb = b.payoffMonth ? ymIndex(b.payoffMonth) : Number.MAX_SAFE_INTEGER;
      return pa - pb || a.name.localeCompare(b.name);
    });

  if (rows.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        No cards with a balance{ownerFilter ? ` for ${ownerFilter}` : ""}.
      </p>
    );
  }

  const start = plan.startMonth;
  const startIdx = ymIndex(start);
  const endIdx = rows.reduce((max, r) => {
    const payoff = r.payoffMonth ? ymIndex(r.payoffMonth) : startIdx;
    const promo = r.promoEndMonth ? ymIndex(r.promoEndMonth) : startIdx;
    const lotEnd = r.lots.reduce((m, l) => Math.max(m, ymIndex(l.promoEndMonth)), startIdx);
    return Math.max(max, payoff, promo, lotEnd);
  }, startIdx + 11);
  const span = endIdx - startIdx + 2;
  const pct = (ym: YearMonth) => ((ymIndex(ym) - startIdx) / span) * 100;

  // Year ticks: January of each year in range, plus the start month unless a January is too close to it.
  const januaries: YearMonth[] = [];
  for (let i = startIdx + 1; i <= endIdx; i++) {
    if (i % 12 === 0) januaries.push(ymFromIndex(i));
  }
  const firstJanuary = januaries[0];
  const startTickFits = firstJanuary === undefined || ymIndex(firstJanuary) - startIdx >= MIN_TICK_GAP_MONTHS;
  const ticks: YearMonth[] = startTickFits ? [start, ...januaries] : januaries;
  const anchoredPct = (ym: YearMonth) => Math.max(0, pct(ym));

  return (
    <div className="space-y-1">
      <div className="flex h-5 select-none">
        <div className="w-32 shrink-0 md:w-44 xl:w-64" />
        <div className="hidden w-24 shrink-0 pr-8 text-right md:block text-[10px] uppercase tracking-wide text-muted-foreground">
          payment
        </div>
        <div className="relative mr-2 flex-1">
          {ticks.map((t) => (
            <span
              key={t}
              className={cn(
                "absolute top-0 whitespace-nowrap text-[11px] text-muted-foreground",
                t !== start && "-translate-x-1/2",
              )}
              style={{ left: `${pct(t)}%` }}
            >
              {monthLabelShort(t)}
            </span>
          ))}
        </div>
      </div>
      <div className="relative">
        <div aria-hidden className="pointer-events-none absolute inset-0 ml-32 mr-2 md:ml-68 xl:ml-88">
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute inset-y-0 w-px bg-[var(--grid-hairline)]"
              style={{ left: `${pct(t)}%` }}
            />
          ))}
        </div>
        <ul className="space-y-1">
          {rows.map((row) => {
            const barEnd = row.payoffMonth ?? ymAdd(start, span - 1);
            const width = Math.max(pct(barEnd) - 0, 1.2);
            return (
              <li key={row.id} className="group flex h-9 items-center">
                <div className="flex w-32 shrink-0 items-center gap-1.5 pr-3 md:w-44 xl:w-64">
                  {onEditCard && (
                    <button
                      type="button"
                      aria-label={`Edit ${row.name}`}
                      onClick={() => onEditCard(row.id)}
                      className="shrink-0 rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
                    >
                      <Pencil className="size-3.5" />
                    </button>
                  )}
                  {/* Below md the bar is too short for the in-bar balance chip, so it moves under the name. */}
                  <span className="min-w-0">
                    <span className="block truncate text-sm">{row.name}</span>
                    <span className="tnum block text-[10px] leading-3 text-muted-foreground md:hidden">
                      {formatCentsWhole(row.balanceCents)}
                    </span>
                  </span>
                  <OwnerChip owner={row.owner} className="hidden border-0 px-0 xl:inline-flex" />
                </div>
                <div className="hidden w-24 shrink-0 items-baseline justify-end gap-0.5 pr-3 md:flex">
                  <InlineMoney
                    cents={row.paymentCents}
                    label={`${row.name} monthly payment`}
                    onSave={(next) =>
                      void updateItem(household.id, "debts", row.id, { paymentCents: next })
                    }
                  />
                  <span className="text-[10px] text-muted-foreground">/mo</span>
                </div>
                <div className="relative h-full flex-1 mr-2">
                  <div
                    className={cn(
                      "absolute top-1/2 h-4 -translate-y-1/2 rounded-[4px] transition-opacity group-hover:opacity-100",
                      BAR[row.status],
                      row.payoffMonth === null && "opacity-40 [mask-image:linear-gradient(to_right,black_60%,transparent)]",
                    )}
                    style={{ left: 0, width: `${width}%` }}
                    title={
                      row.payoffMonth
                        ? `${row.name}: ${formatCents(row.balanceCents)} → paid off ${monthLabel(row.payoffMonth)}`
                        : `${row.name}: not paid off within the plan`
                    }
                  />
                  <span className="tnum pointer-events-none absolute left-1 top-1/2 hidden -translate-y-1/2 rounded bg-card/90 px-1.5 py-px text-[10px] font-medium md:block">
                    {formatCentsWhole(row.balanceCents)}
                  </span>
                  {row.lots.length > 0
                    ? row.lots.map((lot) => (
                        <span
                          key={lot.lotId}
                          aria-hidden
                          title={`${lot.label}: 0% ends ${monthLabel(lot.promoEndMonth)}`}
                          className={cn(
                            "absolute z-10 top-1/2 size-2.5 -translate-y-1/2 rotate-45 border-2 bg-card",
                            pct(lot.promoEndMonth) > 0 && "-translate-x-1/2",
                            lot.crit ? "border-status-crit" : "border-foreground/70",
                          )}
                          style={{ left: `${anchoredPct(lot.promoEndMonth)}%` }}
                        />
                      ))
                    : row.promoEndMonth && (
                        <span
                          aria-hidden
                          title={`0% APR ends ${monthLabel(row.promoEndMonth)}`}
                          className={cn(
                            "absolute z-10 top-1/2 size-2.5 -translate-y-1/2 rotate-45 border-2 bg-card",
                            pct(row.promoEndMonth) > 0 && "-translate-x-1/2",
                            row.status === "crit" ? "border-status-crit" : "border-foreground/70",
                          )}
                          style={{ left: `${anchoredPct(row.promoEndMonth)}%` }}
                        />
                      )}
                  {row.missChip && (
                    <span
                      className={cn(
                        "absolute top-1/2 hidden -translate-y-1/2 whitespace-nowrap rounded-full bg-status-crit/15 md:block px-2 py-0.5 text-[11px] font-medium text-status-crit",
                        width > 70 && "bg-card/90",
                      )}
                      style={
                        width > 70
                          ? { right: `${100 - width + 1}%` }
                          : { left: `${Math.min(width + 2, 78)}%` }
                      }
                    >
                      {row.missChip}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="mr-2 flex flex-wrap gap-x-5 gap-y-1 pt-3 text-[11px] text-muted-foreground md:ml-68 xl:ml-88">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-4 rounded-sm bg-status-good/80" /> clears 0% window
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-4 rounded-sm bg-status-warn/80" /> tight (≤2 mo margin)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-4 rounded-sm bg-status-crit/80" /> misses 0% window
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rotate-45 border-2 border-foreground/70 bg-card" /> 0% APR ends
        </span>
      </div>
    </div>
  );
}
