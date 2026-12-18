"use client";

import { GripVertical } from "lucide-react";
import { useMemo, useState } from "react";
import { useAppData } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { updateHousehold } from "@/lib/db";
import { monthLabel } from "@/lib/format";
import { formatCents } from "@/lib/money";
import type { Debt } from "@/lib/schemas";
import { cn } from "@/lib/utils";

/**
 * Earliest 0% deadline the engine sees for this card at the start month.
 * Mirrors simulate.ts initCards: explicit lots are trimmed to the live balance
 * earliest-deadline first; any remainder rides the card-level promo window.
 */
function effectiveDeadline(debt: Debt): string | null {
  const lots = (debt.lots ?? []).map((l) => ({
    balance: l.principalCents,
    end: l.promoEndMonth,
  }));
  if (lots.length === 0) return debt.promoEndMonth;

  const lotted = lots.reduce((s, l) => s + l.balance, 0);
  if (lotted > debt.balanceCents) {
    let overage = lotted - debt.balanceCents;
    const trimOrder = [...lots].sort((a, b) => {
      if (a.end !== null && b.end === null) return -1;
      if (a.end === null && b.end !== null) return 1;
      if (a.end !== null && b.end !== null && a.end !== b.end) return a.end < b.end ? -1 : 1;
      return 0;
    });
    for (const lot of trimOrder) {
      const cut = Math.min(overage, lot.balance);
      lot.balance -= cut;
      overage -= cut;
      if (overage === 0) break;
    }
  } else if (lotted < debt.balanceCents) {
    lots.push({ balance: debt.balanceCents - lotted, end: debt.promoEndMonth });
  }

  return lots.reduce<string | null>(
    (min, l) => (l.balance > 0 && l.end !== null && (min === null || l.end < min) ? l.end : min),
    null,
  );
}

/** Mirrors the engine's allocationOrder: deadline asc (nulls last), ties smaller balance, no-promo bigger balance, then id. */
function automaticOrder(cards: Debt[]): Debt[] {
  return [...cards].sort((a, b) => {
    const da = effectiveDeadline(a);
    const db = effectiveDeadline(b);
    if (da !== null && db === null) return -1;
    if (da === null && db !== null) return 1;
    if (da !== null && db !== null && da !== db) return da < db ? -1 : 1;
    if (a.balanceCents !== b.balanceCents)
      return da !== null ? a.balanceCents - b.balanceCents : b.balanceCents - a.balanceCents;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function PayoffOrder() {
  const { household, debts } = useAppData();
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const manual = household.strategy === "manual";

  const ordered = useMemo(() => {
    const auto = automaticOrder(
      debts.filter((d) => d.kind === "card" && d.active && d.balanceCents > 0),
    );
    if (household.strategy !== "manual") return auto;
    const rank = new Map(household.manualPriority.map((id, i) => [id, i]));
    return [...auto].sort(
      (a, b) =>
        (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER),
    );
  }, [debts, household.strategy, household.manualPriority]);

  if (ordered.length === 0) return null;

  const drop = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    const ids = ordered.map((d) => d.id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    if (from === -1 || to === -1) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    // Dropping always lands in manual mode — dragging in automatic mode opts in.
    void updateHousehold(household.id, { strategy: "manual", manualPriority: ids });
  };

  return (
    <CollapsibleSection
      storageKey="debts-order"
      className="rounded-2xl border bg-card p-4"
      title={<span className="text-sm font-medium">Payoff order</span>}
      right={
        <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          {manual ? "custom order" : "automatic — soonest 0% deadline first"}
        </span>
      }
    >
      <div className="mt-2 space-y-1.5">
        {ordered.map((debt, i) => {
          const deadline = effectiveDeadline(debt);
          return (
            <div
              key={debt.id}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                setDragId(debt.id);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (overId !== debt.id) setOverId(debt.id);
              }}
              onDragLeave={() => setOverId((v) => (v === debt.id ? null : v))}
              onDrop={(e) => {
                e.preventDefault();
                drop(debt.id);
                setDragId(null);
                setOverId(null);
              }}
              onDragEnd={() => {
                setDragId(null);
                setOverId(null);
              }}
              className={cn(
                "flex cursor-grab items-center gap-3 rounded-xl border px-3 py-2 active:cursor-grabbing",
                dragId === debt.id && "opacity-50",
                overId === debt.id &&
                  dragId !== null &&
                  dragId !== debt.id &&
                  "border-primary/60 bg-primary/[0.04]",
              )}
            >
              <span className="tnum w-5 shrink-0 text-right text-xs text-muted-foreground">
                {i + 1}
              </span>
              <GripVertical aria-hidden className="size-4 shrink-0 text-muted-foreground/70" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{debt.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {deadline ? `0% ends ${monthLabel(deadline)}` : "no 0%"}
              </span>
              <span className="tnum w-24 shrink-0 text-right text-sm font-semibold">
                {formatCents(debt.balanceCents)}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          The forecast pays cards in this order — freed payments go to the top-most unpaid card.
        </p>
        {manual && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void updateHousehold(household.id, { strategy: "deadline-first" })}
          >
            Reset to automatic
          </Button>
        )}
      </div>
    </CollapsibleSection>
  );
}
