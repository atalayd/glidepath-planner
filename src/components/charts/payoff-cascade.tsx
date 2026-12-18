"use client";

import { useReducedMotion } from "motion/react";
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
import { ymIndex } from "@/engine";
import { MUTED_SERIES, slotVar } from "@/lib/colors";
import { monthLabel, monthLabelShort } from "@/lib/format";
import { formatCents, formatCentsWhole } from "@/lib/money";

const SLOT_KEYS = ["c1", "c2", "c3", "c4", "c5"] as const;

type SeriesKey = (typeof SLOT_KEYS)[number] | "other";

type Series = { key: SeriesKey; name: string; color: string };

type Row = { month: string; total: number } & Partial<Record<SeriesKey, number>>;

/** Readability cap on the plotted window. */
const MAX_MONTHS = 72;

/**
 * "The cascade" — stacked stepped bands of each card's monthly payment. When
 * a card is paid off its band vanishes and the survivors thicken: the cascade
 * mechanism made visible. The top five cards by planned payment get the fixed
 * chart slots (alphabetical by name — color follows the entity, never cycled);
 * everything else, including event-created cards, folds into a muted "Other".
 */
export function PayoffCascade({
  plan,
  result,
}: {
  plan: PlanInput;
  result: ForecastResult;
}): ReactElement {
  const reduced = useReducedMotion();

  const active = plan.cards.filter((c) => c.balanceCents > 0);
  if (active.length === 0 || result.months.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-center">
        <p className="text-sm text-muted-foreground">
          No active cards — there&apos;s nothing left to cascade.
        </p>
      </div>
    );
  }

  const top = [...active]
    .sort((a, b) => b.plannedPaymentCents - a.plannedPaymentCents || a.name.localeCompare(b.name))
    .slice(0, SLOT_KEYS.length)
    .sort((a, b) => a.name.localeCompare(b.name));
  const keyOfCard = new Map<string, SeriesKey>(
    top.map((c, i) => [c.id, SLOT_KEYS[i] ?? "other"]),
  );

  // Window: start → debt-free + 2 (full horizon when never debt-free), capped.
  const endIdx = result.debtFreeMonth
    ? ymIndex(result.debtFreeMonth) + 2
    : Number.POSITIVE_INFINITY;
  const windowed = result.months.filter((m) => ymIndex(m.month) <= endIdx);
  const capped = windowed.length > MAX_MONTHS;
  const months = capped ? windowed.slice(0, MAX_MONTHS) : windowed;

  const otherNeeded =
    active.length > top.length ||
    months.some((m) => m.cards.some((c) => !keyOfCard.has(c.cardId) && c.paymentCents > 0));

  const series: Series[] = top.map((c, i) => ({
    key: SLOT_KEYS[i] ?? "other",
    name: c.name,
    color: slotVar(i + 1),
  }));
  if (otherNeeded) series.push({ key: "other", name: "Other", color: MUTED_SERIES });

  const rows: Row[] = months.map((m) => {
    const row: Row = { month: m.month, total: m.paymentsCents / 100 };
    for (const s of series) row[s.key] = 0;
    for (const c of m.cards) {
      const key = keyOfCard.get(c.cardId) ?? "other";
      row[key] = (row[key] ?? 0) + c.paymentCents / 100;
    }
    return row;
  });

  const debtFreeRef =
    result.debtFreeMonth !== null && rows.some((r) => r.month === result.debtFreeMonth)
      ? result.debtFreeMonth
      : null;

  return (
    <div>
      <div className="h-64">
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
              content={({ active: hovered, payload }) => {
                const row = payload?.[0]?.payload as Row | undefined;
                if (!hovered || !row) return null;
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
                        <span>Total paid</span>
                        <span className="tnum ml-auto pl-3">
                          {formatCents(Math.round(row.total * 100))}
                        </span>
                      </p>
                    </div>
                  </div>
                );
              }}
            />
            {debtFreeRef !== null && (
              <ReferenceLine
                x={debtFreeRef}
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
                stackId="cascade"
                type="stepAfter"
                stroke="var(--card)"
                strokeWidth={2}
                fill={s.color}
                fillOpacity={0.7}
                isAnimationActive={!reduced}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {(series.length >= 2 || capped) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          {series.length >= 2 &&
            series.map((s) => (
              <span
                key={s.key}
                className="flex items-center gap-1.5 text-xs text-muted-foreground"
              >
                <span
                  aria-hidden
                  className="size-2.5 rounded-[3px]"
                  style={{ background: s.color }}
                />
                {s.name}
              </span>
            ))}
          {capped && (
            <span className="ml-auto text-[11px] text-muted-foreground">
              first {MAX_MONTHS} months shown
            </span>
          )}
        </div>
      )}
    </div>
  );
}
