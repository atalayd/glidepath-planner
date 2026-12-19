"use client";

import { useReducedMotion } from "motion/react";
import type { ReactElement } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Milestone } from "@/components/forecast/journey-timeline";
import type { ForecastResult } from "@/engine";
import { monthLabel, monthLabelShort } from "@/lib/format";
import { formatCents, formatCentsWhole } from "@/lib/money";
import { cn } from "@/lib/utils";

type Row = { month: string; total: number; paymentsCents: number; freedCents: number };

type ChartNote = { text: string; crit: boolean };

/** Only the first payoffs get on-curve name labels; later ones live in the tooltip. */
const LABELED_PAYOFFS = 6;
const MAX_LABEL_CHARS = 20;

/** Card names for a payoff dot; a long list becomes a count so it can't run into the next dot. */
function payoffLabel(names: string[]): string {
  const joined = names.join(", ");
  if (joined.length <= MAX_LABEL_CHARS) return joined;
  return names.length > 1 ? `${names.length} cards paid off` : `${joined.slice(0, MAX_LABEL_CHARS - 1)}…`;
}

function renderDiamond(props: { cx?: number; cy?: number }): ReactElement<SVGElement> {
  const { cx, cy } = props;
  if (cx === undefined || cy === undefined) return <g />;
  const r = 6;
  return (
    <path
      d={`M${cx},${cy - r} L${cx + r},${cy} L${cx},${cy + r} L${cx - r},${cy} Z`}
      fill="var(--status-crit)"
      stroke="var(--card)"
      strokeWidth={2}
    />
  );
}

/**
 * The hero descent: total card balance sweeping to zero as a gradient area,
 * with payoff dots on the curve, crit diamonds where a 0% window is missed,
 * and a dashed finish line at the debt-free month.
 */
export function JourneyChart({
  result,
  milestones,
}: {
  result: ForecastResult;
  milestones: Milestone[];
}): ReactElement {
  const reduced = useReducedMotion();

  // Trim the flat zero tail so the descent fills the plot (the horizon can
  // run years past debt-free); keep a short tail so the landing reads.
  let lastNonZero = -1;
  result.months.forEach((m, i) => {
    if (m.totalBalanceCents > 0) lastNonZero = i;
  });
  const rows: Row[] = result.months
    .slice(0, Math.min(result.months.length, lastNonZero + 4))
    .map((m) => ({
      month: m.month,
      total: m.totalBalanceCents / 100,
      paymentsCents: m.paymentsCents,
      freedCents: m.recurringFreedCents,
    }));

  if (rows.length === 0) {
    return (
      <div className="flex h-72 items-center justify-center text-center">
        <p className="text-sm text-muted-foreground">
          No balance left. You&apos;re already at zero.
        </p>
      </div>
    );
  }

  const totalByMonth = new Map(rows.map((r) => [r.month, r.total]));

  // Milestones arrive sorted, so same-month payoffs are adjacent; one dot per month.
  const payoffGroups: { month: string; names: string[] }[] = [];
  const missMonths: string[] = [];
  const notesByMonth = new Map<string, ChartNote[]>();
  const addNote = (month: string, note: ChartNote) => {
    const list = notesByMonth.get(month);
    if (list) list.push(note);
    else notesByMonth.set(month, [note]);
  };
  for (const m of milestones) {
    if (m.kind === "payoff") {
      addNote(m.month, { text: `${m.cardName} paid off`, crit: false });
      if (!totalByMonth.has(m.month)) continue;
      const last = payoffGroups[payoffGroups.length - 1];
      if (last && last.month === m.month) last.names.push(m.cardName);
      else payoffGroups.push({ month: m.month, names: [m.cardName] });
    } else if (m.kind === "promo-miss") {
      addNote(m.month, { text: `${m.label} misses its 0% window`, crit: true });
      if (totalByMonth.has(m.month) && !missMonths.includes(m.month)) missMonths.push(m.month);
    }
  }

  return (
    <div className="h-72 md:h-80">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 28, right: 16, bottom: 0, left: 8 }}>
          <defs>
            <linearGradient id="journey-descent-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.32} />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--grid-hairline)" vertical={false} />
          <XAxis
            dataKey="month"
            tickFormatter={monthLabelShort}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
            axisLine={{ stroke: "var(--border)" }}
            tickLine={false}
            interval="preserveStartEnd"
            minTickGap={48}
          />
          <YAxis
            tickFormatter={(v: number) => formatCentsWhole(v * 100)}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={64}
          />
          <Tooltip
            cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
            content={({ active, payload }) => {
              const row = payload?.[0]?.payload as Row | undefined;
              if (!active || !row) return null;
              const notes = notesByMonth.get(row.month);
              return (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                  <p className="font-medium">{monthLabel(row.month)}</p>
                  <div className="tnum mt-1 space-y-0.5 text-muted-foreground">
                    <p>Balance {formatCents(Math.round(row.total * 100))}</p>
                    <p>Paid {formatCents(row.paymentsCents)}</p>
                    <p>Freed {formatCents(row.freedCents)}/mo</p>
                  </div>
                  {notes && notes.length > 0 && (
                    <div className="mt-1 space-y-0.5 border-t pt-1">
                      {notes.map((n) => (
                        <p key={n.text} className="flex items-center gap-1.5">
                          <span
                            aria-hidden
                            className={cn(
                              "size-1.5 shrink-0",
                              n.crit ? "rotate-45 bg-status-crit" : "rounded-full bg-primary",
                            )}
                          />
                          <span className={cn("font-medium", n.crit && "text-status-crit")}>
                            {n.text}
                          </span>
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              );
            }}
          />
          <Area
            dataKey="total"
            type="monotone"
            stroke="var(--primary)"
            strokeWidth={2}
            fill="url(#journey-descent-fill)"
            isAnimationActive={!reduced}
            animationDuration={350}
          />
          {result.debtFreeMonth && totalByMonth.has(result.debtFreeMonth) && (
            <ReferenceLine
              x={result.debtFreeMonth}
              stroke="var(--muted-foreground)"
              strokeDasharray="3 3"
              label={{
                value: "cards paid off",
                fill: "var(--muted-foreground)",
                fontSize: 11,
                position: "insideTopRight",
              }}
            />
          )}
          {payoffGroups.map((g, i) => (
            <ReferenceDot
              key={g.month}
              x={g.month}
              y={totalByMonth.get(g.month) ?? 0}
              r={5}
              fill="var(--primary)"
              stroke="var(--card)"
              strokeWidth={2}
              {...(i < LABELED_PAYOFFS && g.month !== rows.at(-1)?.month
                ? {
                    label: {
                      value: payoffLabel(g.names),
                      className: "hidden sm:block",
                      position: "top" as const,
                      offset: 10,
                      fill: "var(--foreground)",
                      fontSize: 11,
                      fontWeight: 500,
                    },
                  }
                : {})}
            />
          ))}
          {missMonths.map((month) => (
            <ReferenceDot
              key={`miss-${month}`}
              x={month}
              y={totalByMonth.get(month) ?? 0}
              shape={renderDiamond}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
