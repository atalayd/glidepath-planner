"use client";

import type { ReactElement } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatCents, formatCentsWhole } from "@/lib/money";
import { useDrawIn } from "@/components/charts/use-draw-in";

type Slice = { name: string; cents: number; fill: string };

/** Optional color override (e.g. household custom category colors); autoIndex = rank. */
type ColorFor = (category: string, autoIndex: number) => string;

const SLOTS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
] as const;

/**
 * Slots assigned by descending total in fixed order (dataviz: never cycled);
 * categories past five fold into "Other". Shared by both mix views so a
 * category keeps its color when the user switches donut ↔ bars.
 */
function buildSlices(
  totals: Map<string, number>,
  colorFor?: ColorFor,
): { slices: Slice[]; total: number } {
  const sorted = [...totals.entries()]
    .filter(([, cents]) => cents > 0)
    .sort((a, b) => b[1] - a[1]);
  const head = sorted.slice(0, SLOTS.length);
  const tail = sorted.slice(SLOTS.length);

  const slices: Slice[] = head.map(([name, cents], i) => ({
    name,
    cents,
    fill: colorFor ? colorFor(name, i) : (SLOTS[i] ?? "var(--muted-foreground)"),
  }));
  const otherTotal = tail.reduce((s, [, cents]) => s + cents, 0);
  if (otherTotal > 0) {
    slices.push({ name: "Other", cents: otherTotal, fill: "var(--muted-foreground)" });
  }
  return { slices, total: slices.reduce((s, x) => s + x.cents, 0) };
}

function EmptyMix(): ReactElement {
  return (
    <p className="py-6 text-center text-sm text-muted-foreground">
      No cash expenses yet. Add some to see the mix.
    </p>
  );
}

/** Expense mix donut. */
export function CategoryDonut({
  totals,
  colorFor,
}: {
  totals: Map<string, number>;
  colorFor?: ColorFor;
}): ReactElement {
  const drawIn = useDrawIn();
  const { slices, total } = buildSlices(totals, colorFor);
  if (total === 0) return <EmptyMix />;

  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative h-44 w-44 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="cents"
              nameKey="name"
              innerRadius="62%"
              outerRadius="100%"
              paddingAngle={2}
              stroke="var(--card)"
              strokeWidth={2}
              {...drawIn}
            >
              {slices.map((s) => (
                <Cell key={s.name} fill={s.fill} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                const slice = payload?.[0]?.payload as Slice | undefined;
                if (!active || !slice) return null;
                return (
                  <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                    <p className="font-medium capitalize">{slice.name}</p>
                    <p className="tnum mt-0.5 text-muted-foreground">
                      {formatCents(slice.cents)} · {Math.round((slice.cents / total) * 100)}%
                    </p>
                  </div>
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="tnum text-lg font-semibold">{formatCentsWhole(total)}</span>
          <span className="text-[11px] text-muted-foreground">per month</span>
        </div>
      </div>
      <ul className="min-w-44 flex-1 space-y-1.5">
        {slices.map((s) => (
          <li key={s.name} className="flex items-center gap-2 text-sm">
            <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: s.fill }} />
            <span className="min-w-0 flex-1 truncate capitalize text-muted-foreground">
              {s.name}
            </span>
            <span className="tnum">{formatCents(s.cents)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Expense mix as a horizontal bar list — same color assignment as the donut.
 * Every row carries its direct value, so identity never rides on color alone.
 */
export function CategoryBars({
  totals,
  colorFor,
}: {
  totals: Map<string, number>;
  colorFor?: ColorFor;
}): ReactElement {
  const { slices, total } = buildSlices(totals, colorFor);
  if (total === 0) return <EmptyMix />;
  const max = slices[0]?.cents ?? 1;

  return (
    <ul className="space-y-3">
      {slices.map((s) => {
        const pct = Math.round((s.cents / total) * 100);
        return (
          <li key={s.name} title={`${s.name} · ${formatCents(s.cents)} · ${pct}%`}>
            <div className="mb-1 flex items-baseline gap-3 text-sm">
              <span className="min-w-0 flex-1 truncate capitalize">{s.name}</span>
              <span className="tnum shrink-0 text-xs text-muted-foreground">{pct}%</span>
              <span className="tnum shrink-0 font-medium">{formatCents(s.cents)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full"
                style={{ width: `${Math.max((s.cents / max) * 100, 1)}%`, background: s.fill }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
