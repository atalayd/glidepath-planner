"use client";

import { ChartArea, ChartLine } from "lucide-react";
import type { ReactElement } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartSwitcher, useChartChoice } from "@/components/charts/chart-switcher";
import { formatCents, formatCentsWhole } from "@/lib/money";
import type { Snapshot } from "@/lib/schemas";
import { useDrawIn } from "@/components/charts/use-draw-in";

type Point = { day: string; nw: number; assets: number; debts: number };

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

/** "2026-07-09" → "Jul 9" */
function dayLabel(day: string): string {
  const [, m, d] = day.split("-");
  return `${MONTHS[Number(m) - 1] ?? "?"} ${Number(d)}`;
}

/** "2026-07-09" → "Jul 9, 2026" */
function dayLabelFull(day: string): string {
  const [y, m, d] = day.split("-");
  return `${MONTHS[Number(m) - 1] ?? "?"} ${Number(d)}, ${y}`;
}

const VIEWS = [
  { id: "networth", label: "Net worth", icon: ChartArea },
  { id: "split", label: "Assets vs debts", icon: ChartLine },
] as const;

const SPLIT_SERIES = [
  { key: "assets", name: "Assets", color: "var(--chart-1)" },
  { key: "debts", name: "Debts", color: "var(--chart-5)" },
] as const;

const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 11 } as const;

/**
 * Daily net-worth trend from snapshots (one per day, taken on visit).
 * With fewer than two points there is no trend yet — show the current
 * figure and explain how the history accrues.
 */
export function NetWorthChart({
  snapshots,
  currentCents,
}: {
  snapshots: Snapshot[];
  currentCents: number;
}): ReactElement {
  const drawIn = useDrawIn();
  const [choice, setChoice] = useChartChoice("networth-viz", "networth");
  const view = choice === "split" ? "split" : "networth";

  const data: Point[] = [...snapshots]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((s) => ({
      day: s.id,
      nw: (s.assetsCents - s.liabilitiesCents) / 100,
      assets: s.assetsCents / 100,
      debts: s.liabilitiesCents / 100,
    }));

  if (data.length < 2) {
    return (
      <div className="flex h-56 flex-col items-center justify-center gap-1.5 text-center">
        <p className="tnum text-3xl font-semibold tracking-tight">
          {formatCentsWhole(currentCents)}
        </p>
        <p className="text-sm text-muted-foreground">
          Glidepath saves one snapshot a day when you visit. The trend shows after a couple of days.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-2 flex justify-end">
        <ChartSwitcher options={VIEWS} value={view} onChange={setChoice} />
      </div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          {view === "networth" ? (
            <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
              <CartesianGrid stroke="var(--grid-hairline)" vertical={false} />
              <XAxis
                dataKey="day"
                tickFormatter={dayLabel}
                tick={AXIS_TICK}
                axisLine={{ stroke: "var(--border)" }}
                tickLine={false}
                interval="preserveStartEnd"
                minTickGap={48}
                tickMargin={8}
              />
              <YAxis
                tickFormatter={(v: number) => formatCentsWhole(v * 100)}
                tick={AXIS_TICK}
                axisLine={false}
                tickLine={false}
                width={64}
                domain={["auto", "auto"]}
              />
              <Tooltip
                cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
                content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as Point | undefined;
                  if (!active || !point) return null;
                  return (
                    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                      <p className="font-medium">{dayLabelFull(point.day)}</p>
                      <p className="tnum mt-0.5 text-muted-foreground">
                        {formatCents(Math.round(point.nw * 100))} net worth
                      </p>
                    </div>
                  );
                }}
              />
              <Area
                dataKey="nw"
                type="monotone"
                stroke="var(--primary)"
                strokeWidth={2}
                fill="var(--primary)"
                fillOpacity={0.12}
                {...drawIn}
              />
            </AreaChart>
          ) : (
            <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
              <CartesianGrid stroke="var(--grid-hairline)" vertical={false} />
              <XAxis
                dataKey="day"
                tickFormatter={dayLabel}
                tick={AXIS_TICK}
                axisLine={{ stroke: "var(--border)" }}
                tickLine={false}
                interval="preserveStartEnd"
                minTickGap={48}
                tickMargin={8}
              />
              <YAxis
                tickFormatter={(v: number) => formatCentsWhole(v * 100)}
                tick={AXIS_TICK}
                axisLine={false}
                tickLine={false}
                width={64}
                domain={[0, "auto"]}
              />
              <Tooltip
                cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
                content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as Point | undefined;
                  if (!active || !point) return null;
                  return (
                    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                      <p className="font-medium">{dayLabelFull(point.day)}</p>
                      <div className="mt-1 space-y-0.5">
                        {SPLIT_SERIES.map((s) => (
                          <p key={s.key} className="flex items-center gap-1.5">
                            <span
                              aria-hidden
                              className="size-2 rounded-[2px]"
                              style={{ background: s.color }}
                            />
                            <span className="text-muted-foreground">{s.name}</span>
                            <span className="tnum ml-auto pl-3">
                              {formatCents(Math.round(point[s.key] * 100))}
                            </span>
                          </p>
                        ))}
                      </div>
                    </div>
                  );
                }}
              />
              {SPLIT_SERIES.map((s) => (
                <Line
                  key={s.key}
                  dataKey={s.key}
                  name={s.name}
                  type="monotone"
                  stroke={s.color}
                  strokeWidth={2}
                  dot={false}
                  {...drawIn}
                />
              ))}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
      {view === "split" && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {SPLIT_SERIES.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
