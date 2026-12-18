"use client";

import { useMemo } from "react";
import { EVENT_KINDS } from "@/components/plan/event-kind";
import { TagChip } from "@/components/tags/tag-chip";
import { Switch } from "@/components/ui/switch";
import {
  loanPaymentCents,
  simulate,
  type ForecastResult,
  type PlanInput,
} from "@/engine";
import { monthLabel, monthsBetween } from "@/lib/format";
import { formatCents } from "@/lib/money";
import type { PlannedEvent, Tag } from "@/lib/schemas";
import { cn } from "@/lib/utils";

/** Promo windows the plan fails to clear (promo-miss + unpayable alerts). */
export function missCount(result: ForecastResult): number {
  return result.alerts.filter((a) => a.type === "promo-miss" || a.type === "unpayable").length;
}

function ImpactLine({
  event,
  plan,
  result,
}: {
  event: PlannedEvent;
  plan: PlanInput;
  result: ForecastResult;
}) {
  // What-if: the same plan minus this one event; simulate() is µs-fast.
  const without = useMemo(
    () => simulate({ ...plan, events: (plan.events ?? []).filter((e) => e.id !== event.id) }),
    [plan, event.id],
  );

  const parts: { text: string; tone: "good" | "crit" }[] = [];
  const withMonth = result.debtFreeMonth;
  const withoutMonth = without.debtFreeMonth;
  if (withMonth !== null && withoutMonth !== null) {
    const delta = monthsBetween(withoutMonth, withMonth);
    if (delta > 0) parts.push({ text: `card payoff ${delta} mo later`, tone: "crit" });
    if (delta < 0) parts.push({ text: `card payoff ${-delta} mo sooner`, tone: "good" });
  } else if (withMonth === null && withoutMonth !== null) {
    parts.push({ text: "card payoff pushed beyond horizon", tone: "crit" });
  } else if (withMonth !== null && withoutMonth === null) {
    parts.push({ text: "card payoff now within horizon", tone: "good" });
  }
  const missDelta = missCount(result) - missCount(without);
  if (missDelta > 0) {
    parts.push({
      text: `+${missDelta} missed 0% window${missDelta > 1 ? "s" : ""}`,
      tone: "crit",
    });
  }
  if (missDelta < 0) {
    parts.push({
      text: `${missDelta} missed 0% window${missDelta < -1 ? "s" : ""}`,
      tone: "good",
    });
  }

  if (parts.length === 0) {
    return <p className="text-xs text-muted-foreground">No impact on payoff</p>;
  }
  return (
    <p className="text-xs">
      {parts.map((part, i) => (
        <span key={part.text}>
          {i > 0 && <span className="text-muted-foreground"> · </span>}
          <span className={part.tone === "crit" ? "text-status-crit" : "text-status-good"}>
            {part.text}
          </span>
        </span>
      ))}
    </p>
  );
}

export function EventRow({
  event,
  tags,
  plan,
  result,
  onToggle,
  onEdit,
}: {
  event: PlannedEvent;
  tags: Tag[];
  plan: PlanInput;
  result: ForecastResult;
  onToggle: (enabled: boolean) => void;
  onEdit: () => void;
}) {
  const { icon: Icon, label: kindLabel } = EVENT_KINDS[event.kind];
  const eventTags = tags.filter((t) => event.tagIds.includes(t.id));
  const isChange = event.kind === "income-change" || event.kind === "expense-change";
  const amount = isChange
    ? `${event.amountCents >= 0 ? "+" : ""}${formatCents(event.amountCents)}/mo`
    : formatCents(event.amountCents);
  const loanPayment =
    event.kind === "new-loan" && event.termMonths !== null
      ? loanPaymentCents(event.amountCents, event.aprBps ?? 0, event.termMonths)
      : null;

  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl border px-4 py-3 transition-colors hover:bg-secondary/40",
        !event.enabled && "opacity-60",
      )}
    >
      <button
        type="button"
        onClick={onEdit}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="break-words text-sm font-medium">{event.label}</p>
            {eventTags.map((tag) => (
              <TagChip key={tag.id} tag={tag} />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {kindLabel} · {monthLabel(event.startMonth)}
            {loanPayment !== null && event.termMonths !== null && (
              <>
                {" · "}
                <span className="tnum">≈ {formatCents(loanPayment)}/mo</span> for{" "}
                {event.termMonths} mo
              </>
            )}
          </p>
          {event.enabled ? (
            <ImpactLine event={event} plan={plan} result={result} />
          ) : (
            <p className="text-xs text-muted-foreground">Off — not in the forecast</p>
          )}
        </div>
        <p className="tnum shrink-0 text-sm font-semibold">{amount}</p>
      </button>
      <Switch
        checked={event.enabled}
        onCheckedChange={onToggle}
        aria-label={`Include ${event.label} in the forecast`}
      />
    </div>
  );
}
