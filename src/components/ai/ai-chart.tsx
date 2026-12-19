"use client";

import { useState, type ReactElement } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type XAxisTickContentProps,
} from "recharts";
import { z } from "zod";
import { useDrawIn } from "@/components/charts/use-draw-in";

/**
 * Chart spec the AI may embed in an answer as a ```chart fenced block.
 * Values are plain numbers (dollars when unit is "$"); anything that fails
 * this schema renders as a quiet fallback line, never an error.
 */
const chartSpecSchema = z.object({
  type: z.enum(["bar", "line", "donut"]),
  title: z.string().min(1).max(90),
  unit: z.enum(["$", "%"]).optional(),
  points: z
    .array(
      z.object({
        label: z.string().min(1).max(40),
        value: z.number().finite(),
      }),
    )
    .min(2)
    .max(24),
});

export type ChartSpec = z.infer<typeof chartSpecSchema>;

export function parseChartSpec(json: string): ChartSpec | null {
  try {
    return chartSpecSchema.parse(JSON.parse(json));
  } catch {
    return null;
  }
}

const SLOTS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
] as const;

function fmt(v: number, unit: ChartSpec["unit"]): string {
  const n = v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return unit === "$" ? `$${n}` : unit === "%" ? `${n}%` : n;
}

/** Compact axis ticks: $12k / 45% / 1.2k. */
function tick(v: number, unit: ChartSpec["unit"]): string {
  const compact =
    Math.abs(v) >= 1000
      ? `${(v / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k`
      : v.toLocaleString("en-US", { maximumFractionDigits: 0 });
  return unit === "$" ? `$${compact}` : unit === "%" ? `${compact}%` : compact;
}

function SpecTooltip({
  active,
  payload,
  unit,
}: {
  active?: boolean;
  payload?: readonly { payload?: unknown }[];
  unit: ChartSpec["unit"];
}): ReactElement | null {
  const point = payload?.[0]?.payload as { label: string; value: number } | undefined;
  if (!active || !point) return null;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="font-medium">{point.label}</p>
      <p className="tnum mt-0.5 text-muted-foreground">{fmt(point.value, unit)}</p>
    </div>
  );
}

const AXIS_TICK = { fontSize: 10, fill: "var(--muted-foreground)" } as const;

/** Labels every bar shows before Recharts starts hiding some to avoid overlap. */
const MAX_LABELED_BARS = 8;

/** Narrowest slot per bar that still fits a wrapped label such as "Furniture card". */
const MIN_BAR_SLOT_PX = 56;

/** Two-line bar label ("Moving" / "card") so neighbouring names don't collide. */
function WrappedTick({ x, y, payload }: XAxisTickContentProps): ReactElement {
  const words = String(payload.value).split(" ");
  const half = Math.ceil(words.length / 2);
  const lines = words.length > 1 ? [words.slice(0, half).join(" "), words.slice(half).join(" ")] : words;
  return (
    <text x={x} y={y} textAnchor="middle" {...AXIS_TICK}>
      {lines.map((line, i) => (
        <tspan key={i} x={x} dy={i === 0 ? 10 : 11}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

/** Renders one AI-emitted chart spec with the app's validated palette. */
export function AiChart({ spec }: { spec: ChartSpec }): ReactElement {
  const drawIn = useDrawIn();
  const { type, title, unit, points } = spec;
  const [width, setWidth] = useState(0);
  // On a phone the bar labels would run into each other, so the bars lie on their side.
  const sideways =
    width > 0 && points.length <= MAX_LABELED_BARS && width / points.length < MIN_BAR_SLOT_PX;

  return (
    <div className="my-2 rounded-xl border bg-card p-3">
      <p className="mb-2 text-xs font-medium">{title}</p>
      {type === "donut" ? (
        <DonutBody unit={unit} points={points} />
      ) : (
        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%" onResize={(w) => setWidth(w)}>
            {type === "bar" && sideways ? (
              <BarChart
                data={points}
                layout="vertical"
                margin={{ top: 0, right: 8, bottom: 0, left: 0 }}
              >
                <CartesianGrid horizontal={false} stroke="var(--grid-hairline)" />
                <XAxis
                  type="number"
                  tick={AXIS_TICK}
                  tickFormatter={(v: number) => tick(v, unit)}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  tick={AXIS_TICK}
                  width="auto"
                  interval={0}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "var(--secondary)" }}
                  content={(p) => <SpecTooltip {...p} unit={unit} />}
                />
                <Bar
                  dataKey="value"
                  fill="var(--chart-1)"
                  radius={[0, 4, 4, 0]}
                  maxBarSize={18}
                  {...drawIn}
                />
              </BarChart>
            ) : type === "bar" ? (
              <BarChart data={points} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--grid-hairline)" />
                <XAxis
                  dataKey="label"
                  tick={WrappedTick}
                  height={30}
                  axisLine={false}
                  tickLine={false}
                  {...(points.length <= MAX_LABELED_BARS ? { interval: 0 } : {})}
                />
                <YAxis
                  tick={AXIS_TICK}
                  tickFormatter={(v: number) => tick(v, unit)}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                />
                <Tooltip
                  cursor={{ fill: "var(--secondary)" }}
                  content={(p) => <SpecTooltip {...p} unit={unit} />}
                />
                <Bar
                  dataKey="value"
                  fill="var(--chart-1)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                  {...drawIn}
                />
              </BarChart>
            ) : (
              <LineChart data={points} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--grid-hairline)" />
                <XAxis
                  dataKey="label"
                  tick={AXIS_TICK}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                />
                <YAxis
                  tick={AXIS_TICK}
                  tickFormatter={(v: number) => tick(v, unit)}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                />
                <Tooltip content={(p) => <SpecTooltip {...p} unit={unit} />} />
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4 }}
                  {...drawIn}
                />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

/** Slots by descending value in fixed order; past five folds into "Other". */
function DonutBody({
  unit,
  points,
}: {
  unit: ChartSpec["unit"];
  points: ChartSpec["points"];
}): ReactElement {
  const drawIn = useDrawIn();
  const sorted = [...points].filter((p) => p.value > 0).sort((a, b) => b.value - a.value);
  const head = sorted.slice(0, SLOTS.length);
  const tail = sorted.slice(SLOTS.length);
  const slices = head.map((p, i) => ({
    ...p,
    fill: SLOTS[i] ?? "var(--muted-foreground)",
  }));
  const otherTotal = tail.reduce((s, p) => s + p.value, 0);
  if (otherTotal > 0) {
    slices.push({ label: "Other", value: otherTotal, fill: "var(--muted-foreground)" });
  }
  const total = slices.reduce((s, p) => s + p.value, 0);
  if (total === 0) return <p className="text-xs text-muted-foreground">Nothing to chart.</p>;

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="h-32 w-32 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="label"
              innerRadius="62%"
              outerRadius="100%"
              paddingAngle={2}
              stroke="var(--card)"
              strokeWidth={2}
              {...drawIn}
            >
              {slices.map((s) => (
                <Cell key={s.label} fill={s.fill} />
              ))}
            </Pie>
            <Tooltip content={(p) => <SpecTooltip {...p} unit={unit} />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="min-w-36 flex-1 space-y-1">
        {slices.map((s) => (
          <li key={s.label} className="flex items-center gap-2 text-xs">
            <span aria-hidden className="size-2 rounded-[3px]" style={{ background: s.fill }} />
            <span className="min-w-0 flex-1 truncate text-muted-foreground">{s.label}</span>
            <span className="tnum">{fmt(s.value, unit)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
