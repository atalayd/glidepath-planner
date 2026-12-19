"use client";

import type { ReactElement } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { PacePoint } from "@/lib/checkin";
import { formatCents, formatCentsWhole } from "@/lib/money";
import type { CheckinTxn } from "@/lib/schemas";
import { useDrawIn } from "@/components/charts/use-draw-in";

/** Month-to-date spending against straight-line plan and realistic budgets. */
export function SpendingPace({
  points,
  txns,
  monthShort,
  planCents,
  realisticCents,
}: {
  points: readonly PacePoint[];
  txns: readonly CheckinTxn[];
  monthShort: string;
  planCents: number;
  realisticCents: number;
}): ReactElement {
  const drawIn = useDrawIn();
  const rows = points.map((p) => ({
    ...p,
    cumulative: p.cumulativeCents / 100,
    plan: p.planCents / 100,
    realistic: p.realisticCents / 100,
  }));
  const passedPlan = points.find((p) => p.cumulativeCents >= planCents);
  const last = points[points.length - 1];
  const topOfDay = (day: number): CheckinTxn[] =>
    txns
      .filter((t) => Number(t.date.slice(8, 10)) === day)
      .sort((a, b) => b.amountCents - a.amountCents)
      .slice(0, 3);

  return (
    <div className="space-y-3">
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="paceFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
                <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--grid-hairline)" vertical={false} />
            <XAxis
              dataKey="day"
              tickFormatter={(d: number) => `${monthShort} ${d}`}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              axisLine={{ stroke: "var(--border)" }}
              tickLine={false}
              interval="preserveStartEnd"
              minTickGap={36}
            />
            <YAxis
              tickFormatter={(v: number) => (v < 1000 ? `$${Math.round(v)}` : `$${Math.round(v / 100) / 10}k`)}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={36}
            />
            <Tooltip
              cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as PacePoint | undefined;
                if (!active || !row) return null;
                const top = topOfDay(row.day);
                return (
                  <div className="max-w-60 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                    <p className="font-medium">
                      {monthShort} {row.day} · {formatCents(row.dayCents)} that day
                    </p>
                    {top.map((t, i) => (
                      <p key={i} className="flex gap-2 text-muted-foreground">
                        <span className="min-w-0 flex-1 truncate">{t.merchant}</span>
                        <span className="tnum">{formatCentsWhole(t.amountCents)}</span>
                      </p>
                    ))}
                    <div className="mt-1 space-y-0.5 border-t pt-1">
                      <p className="flex gap-3">
                        <span>Month so far</span>
                        <span className="tnum ml-auto font-medium">{formatCentsWhole(row.cumulativeCents)}</span>
                      </p>
                      <p className="flex gap-3 text-muted-foreground">
                        <span>Plan pace</span>
                        <span className="tnum ml-auto">{formatCentsWhole(row.planCents)}</span>
                      </p>
                    </div>
                  </div>
                );
              }}
            />
            <Area
              dataKey="cumulative"
              type="stepAfter"
              stroke="var(--chart-1)"
              strokeWidth={2}
              fill="url(#paceFill)"
              {...drawIn}
            />
            <Line
              dataKey="realistic"
              stroke="var(--chart-2)"
              strokeWidth={1.5}
              strokeDasharray="5 4"
              dot={false}
              {...drawIn}
            />
            <Line
              dataKey="plan"
              stroke="var(--muted-foreground)"
              strokeWidth={1.5}
              strokeDasharray="2 3"
              dot={false}
              {...drawIn}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-0.5 w-4 rounded bg-[var(--chart-1)]" /> Spent so far
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-0 w-4 border-t-2 border-dashed border-[var(--chart-2)]" /> Realistic{" "}
          {formatCentsWhole(realisticCents)}
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-0 w-4 border-t-2 border-dotted border-muted-foreground" /> Plan{" "}
          {formatCentsWhole(planCents)}
        </span>
      </div>
      {last && (
        <p className="text-sm text-muted-foreground">
          {passedPlan ? (
            <>
              The whole month&apos;s plan was used up by{" "}
              <strong className="font-semibold text-foreground">
                {monthShort} {passedPlan.day}
              </strong>
              . Month total{" "}
              <strong className="tnum font-semibold text-foreground">
                {formatCentsWhole(last.cumulativeCents)}
              </strong>
              .
            </>
          ) : (
            <>
              Stayed inside the plan: {formatCentsWhole(last.cumulativeCents)} of{" "}
              {formatCentsWhole(planCents)}.
            </>
          )}
        </p>
      )}
    </div>
  );
}
