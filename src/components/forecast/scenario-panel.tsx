"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import type { ForecastResult, PlanInput, Strategy } from "@/engine";
import { AnimatedMonth } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { monthsBetween } from "@/lib/format";
import { formatCents } from "@/lib/money";
import { cn } from "@/lib/utils";

export type Scenario = {
  extraMonthlyCents: number;
  strategy: Strategy;
  manualPriority: string[];
};

const EXTRA_MAX = 3_000_00;
const EXTRA_STEP = 25_00;

export function ScenarioPanel({
  plan,
  scenario,
  onChange,
  baseline,
  current,
  dirty,
  saving,
  onSave,
  onReset,
}: {
  plan: PlanInput;
  scenario: Scenario;
  onChange: (next: Scenario) => void;
  baseline: ForecastResult;
  current: ForecastResult;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onReset: () => void;
}) {
  const deltaMonths =
    baseline.debtFreeMonth && current.debtFreeMonth
      ? monthsBetween(current.debtFreeMonth, baseline.debtFreeMonth)
      : 0;
  const missesBefore = baseline.alerts.filter((a) => a.type !== "negative-cash-flow").length;
  const missesNow = current.alerts.filter((a) => a.type !== "negative-cash-flow").length;

  const orderedCards =
    scenario.strategy === "manual"
      ? [...plan.cards]
          .filter((c) => c.balanceCents > 0)
          .sort((a, b) => {
            const ia = scenario.manualPriority.indexOf(a.id);
            const ib = scenario.manualPriority.indexOf(b.id);
            return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
          })
      : [];

  const move = (id: string, dir: -1 | 1) => {
    const ids = orderedCards.map((c) => c.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    const next = [...ids];
    const a = next[i];
    const b = next[j];
    if (a === undefined || b === undefined) return;
    next[i] = b;
    next[j] = a;
    onChange({ ...scenario, manualPriority: next });
  };

  return (
    <aside className="space-y-5 rounded-2xl border bg-card p-5">
      <div>
        <h2 className="font-medium">Scenario</h2>
        <p className="text-xs text-muted-foreground">changes show right away. Save to keep them.</p>
      </div>

      <div>
        <div className="mb-1.5 flex items-baseline justify-between">
          <label htmlFor="extra" className="text-[13px] font-medium text-muted-foreground">
            Extra toward debt
          </label>
          <span className="tnum text-sm font-semibold text-primary">
            {formatCents(scenario.extraMonthlyCents)}/mo
          </span>
        </div>
        <input
          id="extra"
          type="range"
          min={0}
          max={EXTRA_MAX}
          step={EXTRA_STEP}
          value={scenario.extraMonthlyCents}
          onChange={(e) => onChange({ ...scenario, extraMonthlyCents: Number(e.target.value) })}
          className="w-full accent-[var(--primary)]"
        />
      </div>

      <div>
        <p className="mb-1.5 text-[13px] font-medium text-muted-foreground">
          Freed cash goes to
        </p>
        <div className="flex rounded-lg border p-0.5">
          {(
            [
              ["deadline-first", "Soonest 0% deadline"],
              ["manual", "My order"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() =>
                onChange({
                  ...scenario,
                  strategy: value,
                  manualPriority:
                    value === "manual" && scenario.manualPriority.length === 0
                      ? plan.cards.filter((c) => c.balanceCents > 0).map((c) => c.id)
                      : scenario.manualPriority,
                })
              }
              className={cn(
                "flex-1 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors",
                scenario.strategy === value && "bg-secondary text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {scenario.strategy === "manual" && (
          <ol className="mt-2 space-y-1">
            {orderedCards.map((c, i) => (
              <li
                key={c.id}
                className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs"
              >
                <span className="w-4 text-muted-foreground">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <button
                  type="button"
                  aria-label={`Move ${c.name} up`}
                  onClick={() => move(c.id, -1)}
                  className="rounded p-0.5 text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-30"
                  disabled={i === 0}
                >
                  <ArrowUp className="size-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${c.name} down`}
                  onClick={() => move(c.id, 1)}
                  className="rounded p-0.5 text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-30"
                  disabled={i === orderedCards.length - 1}
                >
                  <ArrowDown className="size-3.5" />
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="space-y-2 rounded-xl bg-secondary/50 p-3.5 text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Card payoff</span>
          <span className="tnum font-medium">
            {current.debtFreeMonth ? <AnimatedMonth month={current.debtFreeMonth} /> : "—"}
            {deltaMonths !== 0 && (
              <span className={cn("ml-1.5", deltaMonths > 0 ? "text-status-good" : "text-status-crit")}>
                {deltaMonths > 0 ? `${deltaMonths} mo sooner` : `${-deltaMonths} mo later`}
              </span>
            )}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">0% windows missed</span>
          <span className="tnum font-medium">
            {missesNow}
            {missesNow !== missesBefore && (
              <span className={cn("ml-1.5", missesNow < missesBefore ? "text-status-good" : "text-status-crit")}>
                was {missesBefore}
              </span>
            )}
          </span>
        </div>
      </div>

      <div className="flex gap-2">
        <Button className="flex-1" disabled={!dirty || saving} onClick={onSave}>
          {saving ? "Saving…" : "Save as plan"}
        </Button>
        <Button variant="outline" disabled={!dirty || saving} onClick={onReset}>
          Reset
        </Button>
      </div>
    </aside>
  );
}
