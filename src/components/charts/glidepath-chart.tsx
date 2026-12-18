"use client";

import type { ReactElement } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ForecastResult, PlanInput } from "@/engine";
import { formatCents, formatCentsWhole } from "@/lib/money";
import { monthLabel, monthLabelShort } from "@/lib/format";
import { useDrawIn } from "@/components/charts/use-draw-in";

const OWNER_KEYS = ["s0", "s1", "s2", "s3", "s4"] as const;
const OWNER_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
] as const;

type SeriesKey = (typeof OWNER_KEYS)[number] | "other";

type Series = { key: SeriesKey; name: string; color: string };

type Row = { month: string; total: number } & Partial<Record<SeriesKey, number>>;

/**
 * "The Glidepath" — stacked per-owner card balances sweeping down to zero.
 * Owner slots are assigned in fixed alphabetical order (dataviz: color follows
 * the entity, never cycled); owners past five — and cards created by planned
 * events, which have no owner — fold into a muted "Other".
 */
export function GlidepathChart({
  plan,
  result,
}: {
  plan: PlanInput;
  result: ForecastResult;
}): ReactElement {
  const drawIn = useDrawIn();
  const owners = [...new Set(plan.cards.map((c) => c.owner))].sort();
  const named = owners.slice(0, OWNER_KEYS.length);
  const keyOfOwner = new Map<string, SeriesKey>(named.map((o, i) => [o, OWNER_KEYS[i] ?? "other"]));
  const keyOfCard = new Map<string, SeriesKey>(
    plan.cards.map((c) => [c.id, keyOfOwner.get(c.owner) ?? "other"]),
  );

  const otherNeeded =
    owners.length > named.length ||
    result.months.some((m) => m.cards.some((c) => !keyOfCard.has(c.cardId)));

  const series: Series[] = named.map((name, i) => ({
    key: OWNER_KEYS[i] ?? "other",
    name,
    color: OWNER_COLORS[i] ?? "var(--muted-foreground)",
  }));
  if (otherNeeded) series.push({ key: "other", name: "Other", color: "var(--muted-foreground)" });

  const rows: Row[] = result.months.map((m) => {
    const row: Row = { month: m.month, total: m.totalBalanceCents / 100 };
    for (const s of series) row[s.key] = 0;
    for (const c of m.cards) {
      const key = keyOfCard.get(c.cardId) ?? "other";
      row[key] = (row[key] ?? 0) + c.balanceCents / 100;
    }
    return row;
  });

  const hasDebt = rows.some((r) => r.total > 0);
  if (rows.length === 0 || !hasDebt) {
    return (
      <div className="flex h-56 items-center justify-center text-center">
        <p className="text-sm text-muted-foreground">
          No card balances left. You&apos;re already at zero.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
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
                return (
                  <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                    <p className="font-medium">{monthLabel(row.month)}</p>
                    <div className="mt-1 space-y-0.5">
                      {series.map((s) => (
                        <p key={s.key} className="flex items-center gap-1.5">
                          <span
                            aria-hidden
                            className="size-2 rounded-[2px]"
                            style={{ background: s.color }}
                          />
                          <span className="text-muted-foreground">{s.name}</span>
                          <span className="tnum ml-auto pl-3">
                            {formatCents(Math.round((row[s.key] ?? 0) * 100))}
                          </span>
                        </p>
                      ))}
                      <p className="mt-1 flex items-center gap-1.5 border-t pt-1 font-medium">
                        <span>Total</span>
                        <span className="tnum ml-auto pl-3">
                          {formatCents(Math.round(row.total * 100))}
                        </span>
                      </p>
                    </div>
                  </div>
                );
              }}
            />
            {result.debtFreeMonth && (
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
            {series.map((s) => (
              <Area
                key={s.key}
                dataKey={s.key}
                name={s.name}
                stackId="glidepath"
                type="monotone"
                stroke="var(--card)"
                strokeWidth={2}
                fill={s.color}
                fillOpacity={0.7}
                {...drawIn}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {series.length >= 2 && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {series.map((s) => (
            <span
              key={s.key}
              className="flex items-center gap-1.5 text-xs text-muted-foreground"
            >
              <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
