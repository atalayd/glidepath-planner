"use client";

import { useMemo, useState, type ReactElement } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAppData } from "@/components/layout/app-shell";
import { categoryColor, MUTED_SERIES } from "@/lib/colors";
import { formatCents, formatCentsWhole } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useDrawIn } from "@/components/charts/use-draw-in";

/** Categories shown as their own bar; the rest fold into "Other". */
const TOP_CATEGORIES = 4;

/** Longest category name the axis shows before cutting it with an ellipsis. */
const TICK_LIMIT = 12;

type StepKind = "income" | "deduction" | "result";

type Step = {
  name: string;
  kind: StepKind;
  /** Magnitude for income/deduction; signed for the result bar. */
  amountCents: number;
  /** Running total after this step. */
  runningCents: number;
  note: string | null;
  // Not named "fill": Recharts paints every bar in a row with a row-level fill,
  // which would color the invisible base bars too.
  color: string;
  /** Stacked-bar geometry in dollars: invisible bases + visible deltas. */
  baseUp: number;
  deltaUp: number;
  baseNeg: number;
  deltaNeg: number;
  labelUp: string;
  labelDown: string;
};

type RawStep = Pick<Step, "name" | "kind" | "amountCents" | "note" | "color">;

/** "$4k" ticks, so a phone-width axis doesn't run its labels together. */
function compactDollars(v: number): string {
  if (Math.abs(v) < 1000) return formatCentsWhole(v * 100).replace("-", "−");
  const k = (Math.abs(v) / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 });
  return `${v < 0 ? "−" : ""}$${k}k`;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Bar spanning [from, to] cents, decomposed so it stacks correctly on either side of zero. */
function toStep(raw: RawStep, from: number, to: number): Step {
  const lo = Math.min(from, to) / 100;
  const hi = Math.max(from, to) / 100;
  const baseUp = Math.max(lo, 0);
  const deltaUp = Math.max(hi, 0) - baseUp;
  const baseNeg = Math.min(hi, 0);
  const deltaNeg = Math.min(lo, 0) - baseNeg;
  const label =
    raw.kind === "deduction"
      ? `−${formatCentsWhole(raw.amountCents)}`
      : formatCentsWhole(raw.amountCents).replace("-", "−");
  return {
    ...raw,
    runningCents: to,
    baseUp,
    deltaUp,
    baseNeg,
    deltaNeg,
    labelUp: hi > 0 ? label : "",
    labelDown: hi > 0 ? "" : label,
  };
}

/**
 * The full picture where the money goes: income, minus each expense category
 * (top ones, then an "Other" fold), minus card payments, equals left over.
 * The result bar wears status color — sign IS status here, deliberately.
 */
export function CashWaterfall({ className }: { className?: string }): ReactElement {
  const drawIn = useDrawIn();
  const { household, debts, incomes, expenses } = useAppData();
  // On a phone eight upright bars leave no room for their names and amounts,
  // so the waterfall lies on its side with one row per step.
  const [sideways, setSideways] = useState(false);

  const data = useMemo<Step[]>(() => {
    const incomeTotal = incomes.reduce((s, i) => s + i.amountCents, 0);
    const loanTotal = debts
      .filter((d) => d.kind === "loan" && d.active)
      .reduce((s, d) => s + d.paymentCents, 0);
    const totals = new Map<string, number>();
    for (const e of expenses) {
      if (e.paidFrom === "card") continue;
      totals.set(e.category, (totals.get(e.category) ?? 0) + e.amountCents);
    }
    if (loanTotal > 0) totals.set("loans", (totals.get("loans") ?? 0) + loanTotal);

    const sorted = [...totals.entries()].filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
    // The "other" category joins the fold, or the chart would show two "Other" bars.
    const named = sorted.filter(([cat]) => cat !== "other");
    // Folding a single category into "Other" would only hide its name.
    const head = named.length > TOP_CATEGORIES + 1 ? named.slice(0, TOP_CATEGORIES) : named;
    const foldsSmaller = head.length < named.length;
    const otherCents =
      named.slice(head.length).reduce((s, [, c]) => s + c, 0) + (totals.get("other") ?? 0);
    const cardCents =
      debts
        .filter((d) => d.kind === "card" && d.active)
        .reduce((s, d) => s + d.paymentCents, 0) + household.extraMonthlyCents;

    if (incomeTotal === 0 && sorted.length === 0 && cardCents === 0) return [];

    const raw: RawStep[] = [
      { name: "Income", kind: "income", amountCents: incomeTotal, note: null, color: "var(--primary)" },
      ...head.map(([cat, cents], i) => ({
        name: capitalize(cat),
        kind: "deduction" as const,
        amountCents: cents,
        note: null,
        color: categoryColor(household, cat, i),
      })),
    ];
    if (otherCents > 0) {
      raw.push({
        name: "Other",
        kind: "deduction",
        amountCents: otherCents,
        note: foldsSmaller ? "smaller categories" : null,
        color: MUTED_SERIES,
      });
    }
    if (cardCents > 0) {
      raw.push({
        name: "Cards",
        kind: "deduction",
        amountCents: cardCents,
        note:
          household.extraMonthlyCents > 0
            ? `card payments incl. ${formatCents(household.extraMonthlyCents)} extra`
            : "card payments",
        color: MUTED_SERIES,
      });
    }

    let running = 0;
    const steps = raw.map((r) => {
      const prev = running;
      running = r.kind === "income" ? prev + r.amountCents : prev - r.amountCents;
      return toStep(r, prev, running);
    });
    steps.push(
      toStep(
        {
          name: "Left over",
          kind: "result",
          amountCents: running,
          note: "left for debt each month",
          color: running >= 0 ? "var(--status-good)" : "var(--status-crit)",
        },
        0,
        running,
      ),
    );
    return steps;
  }, [household, debts, incomes, expenses]);

  if (data.length === 0) {
    return (
      <div className={cn("flex h-64 items-center justify-center text-center", className)}>
        <p className="text-sm text-muted-foreground">
          Add income and expenses to see where the money goes.
        </p>
      </div>
    );
  }

  const hasNegative = data.some((d) => d.deltaNeg < 0);
  const truncate = (name: string): string =>
    name.length > TICK_LIMIT ? `${name.slice(0, TICK_LIMIT - 1)}…` : name;
  const tick = { fill: "var(--muted-foreground)", fontSize: 11 };

  return (
    <div className={cn("h-64", className)}>
      <ResponsiveContainer
        width="100%"
        height="100%"
        onResize={(w) => setSideways(w > 0 && w < 480)}
      >
        <BarChart
          data={data}
          layout={sideways ? "vertical" : "horizontal"}
          // Positive and negative pieces stack out from zero on their own sides; with the
          // default offset a step that crosses zero lost the part below it.
          stackOffset="sign"
          margin={
            sideways
              ? { top: 0, right: 16, bottom: 0, left: 0 }
              : { top: 20, right: 8, bottom: 0, left: 8 }
          }
        >
          <CartesianGrid
            stroke="var(--grid-hairline)"
            vertical={sideways}
            horizontal={!sideways}
          />
          {sideways ? (
            <XAxis
              type="number"
              tickFormatter={compactDollars}
              tick={tick}
              axisLine={false}
              tickLine={false}
            />
          ) : (
            <XAxis
              dataKey="name"
              interval={0}
              tickFormatter={truncate}
              tick={tick}
              axisLine={{ stroke: "var(--border)" }}
              tickLine={false}
            />
          )}
          {sideways ? (
            <YAxis
              type="category"
              dataKey="name"
              interval={0}
              tickFormatter={truncate}
              tick={tick}
              axisLine={{ stroke: "var(--border)" }}
              tickLine={false}
              width="auto"
            />
          ) : (
            <YAxis
              tickFormatter={(v: number) => formatCentsWhole(v * 100)}
              tick={tick}
              axisLine={false}
              tickLine={false}
              width={56}
            />
          )}
          {hasNegative &&
            (sideways ? (
              <ReferenceLine x={0} stroke="var(--border)" />
            ) : (
              <ReferenceLine y={0} stroke="var(--border)" />
            ))}
          <Tooltip
            cursor={{ fill: "var(--muted-foreground)", fillOpacity: 0.08 }}
            content={({ active, payload }) => {
              const step = payload?.[0]?.payload as Step | undefined;
              if (!active || !step) return null;
              const signed =
                step.kind === "deduction"
                  ? `−${formatCents(step.amountCents)}`
                  : step.amountCents < 0
                    ? `−${formatCents(-step.amountCents)}`
                    : formatCents(step.amountCents);
              return (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                  <p className="font-medium">{step.name}</p>
                  <p className="tnum mt-0.5 text-muted-foreground">{signed}/mo</p>
                  {step.note && <p className="mt-0.5 text-muted-foreground">{step.note}</p>}
                  {step.kind === "deduction" && (
                    <p className="tnum mt-1 border-t pt-1 font-medium">
                      {step.runningCents < 0 ? "−" : ""}
                      {formatCents(Math.abs(step.runningCents))} left
                    </p>
                  )}
                </div>
              );
            }}
          />
          <Bar dataKey="baseUp" stackId="w" fill="transparent" isAnimationActive={false} maxBarSize={24} />
          <Bar
            dataKey="deltaUp"
            stackId="w"
            {...drawIn}
            maxBarSize={24}
            radius={sideways ? [0, 4, 4, 0] : [4, 4, 0, 0]}
          >
            {data.map((d, i) => (
              <Cell key={`${d.name}-${i}`} fill={d.color} />
            ))}
            <LabelList
              dataKey="labelUp"
              position={sideways ? "right" : "top"}
              fill="var(--foreground)"
              fontSize={10}
              className="tnum"
            />
          </Bar>
          <Bar dataKey="baseNeg" stackId="w" fill="transparent" isAnimationActive={false} maxBarSize={24} />
          <Bar
            dataKey="deltaNeg"
            stackId="w"
            {...drawIn}
            maxBarSize={24}
            // Recharts mirrors the corners of a bar that grows below zero, so the same
            // radius rounds its far end instead of the end at zero.
            radius={sideways ? [0, 4, 4, 0] : [4, 4, 0, 0]}
          >
            {data.map((d, i) => (
              <Cell key={`${d.name}-${i}`} fill={d.color} />
            ))}
            <LabelList
              dataKey="labelDown"
              // Label sides are mirrored the same way: "left" lands just right of where a
              // sideways bar below zero starts, beside every other amount.
              position={sideways ? "left" : "bottom"}
              fill="var(--foreground)"
              fontSize={10}
              className="tnum"
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
