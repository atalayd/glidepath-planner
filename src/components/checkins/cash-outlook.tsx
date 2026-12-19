"use client";

import { useState, type ReactElement } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Collapse } from "@/components/ui/collapsible-section";
import { runningBalance, type BalancePoint } from "@/lib/checkin";
import { formatCents, formatCentsWhole } from "@/lib/money";
import type { Checkin } from "@/lib/schemas";
import { useDrawIn } from "@/components/charts/use-draw-in";

const TICKS = [1, 5, 10, 15, 20, 25, 30];

/** Checking balance stepping through next month's known bills and paychecks. */
export function CashOutlook({ outlook }: { outlook: Checkin["outlook"] }): ReactElement {
  const drawIn = useDrawIn();
  const [showAll, setShowAll] = useState(false);
  const { points, low, endCents } = runningBalance(outlook.startCents, outlook.events);
  const rows = [...points, { day: 31, balanceCents: endCents, events: [] }].map((p) => ({
    ...p,
    balance: p.balanceCents / 100,
  }));
  const dayName = (day: number): string => (day === 0 ? "Today" : `${outlook.monthName} ${day}`);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          { label: "Today", cents: outlook.startCents, when: "" },
          { label: "Lowest", cents: low.balanceCents, when: dayName(low.day) },
          { label: `End of ${outlook.monthName}`, cents: endCents, when: "" },
        ].map(({ label, cents, when }) => (
          <div key={label} className="rounded-xl bg-secondary/50 px-2 py-2">
            <p className="truncate text-[11px] text-muted-foreground">{label}</p>
            <p className="tnum text-base font-semibold">{formatCentsWhole(cents)}</p>
            {when && <p className="text-[11px] text-muted-foreground">{when}</p>}
          </div>
        ))}
      </div>
      <div className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 12, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--grid-hairline)" vertical={false} />
            <XAxis
              dataKey="day"
              type="number"
              domain={[0, 31]}
              ticks={TICKS}
              tickFormatter={(d: number) => `${outlook.monthName} ${d}`}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              axisLine={{ stroke: "var(--border)" }}
              tickLine={false}
              minTickGap={24}
            />
            <YAxis
              tickFormatter={(v: number) => (v === 0 ? "$0" : `$${Math.round(v / 1000)}k`)}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={36}
            />
            <ReferenceLine y={0} stroke="var(--border)" />
            <Tooltip
              cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as BalancePoint | undefined;
                if (!active || !row || row.day > 30) return null;
                return (
                  <div className="max-w-60 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                    <p className="flex gap-3 font-medium">
                      {dayName(row.day)}
                      <span className="tnum ml-auto">{formatCentsWhole(row.balanceCents)}</span>
                    </p>
                    {row.events.map((e, i) => (
                      <p key={i} className="flex gap-3 text-muted-foreground">
                        <span className="min-w-0 flex-1 truncate">{e.label}</span>
                        <span className="tnum">
                          {e.cents > 0 ? "+" : "−"}
                          {formatCentsWhole(Math.abs(e.cents))}
                        </span>
                      </p>
                    ))}
                  </div>
                );
              }}
            />
            <Line
              dataKey="balance"
              type="stepAfter"
              stroke="var(--chart-1)"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
              {...drawIn}
            />
            <ReferenceDot
              x={low.day}
              y={low.balanceCents / 100}
              r={5}
              fill="var(--chart-3)"
              stroke="var(--card)"
              strokeWidth={2}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <button
        type="button"
        aria-expanded={showAll}
        onClick={() => setShowAll((v) => !v)}
        className="w-full rounded-lg border py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary/40 hover:text-foreground"
      >
        {showAll ? "Hide the list" : `See all ${outlook.events.length} bills and paychecks`}
      </button>
      <Collapse open={showAll}>
        <ul className="divide-y text-sm">
          {points.slice(1).flatMap((p) =>
            p.events.map((e, i) => (
              <li key={`${p.day}-${i}`} className="flex gap-3 py-1.5">
                <span className="tnum w-14 shrink-0 text-xs text-muted-foreground">{dayName(p.day)}</span>
                <span className="min-w-0 flex-1 truncate">{e.label}</span>
                <span className="tnum shrink-0">
                  {e.cents > 0 ? "+" : "−"}
                  {formatCents(Math.abs(e.cents))}
                </span>
              </li>
            )),
          )}
        </ul>
      </Collapse>
    </div>
  );
}
