"use client";

import type { ReactElement } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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

type Point = { month: string; freed: number };

/**
 * Stepped area of recurring freed-up payments over time — the number the
 * Excel could never show. Steps up every time a card is paid off.
 */
export function FreedCashChart({ result }: { result: ForecastResult }) {
  const drawIn = useDrawIn();
  const data: Point[] = result.months.map((m) => ({
    month: m.month,
    freed: m.recurringFreedCents / 100,
  }));

  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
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
            width={56}
          />
          <Tooltip
            cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as Point | undefined;
              if (!active || !point) return null;
              return (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                  <p className="font-medium">{monthLabel(point.month)}</p>
                  <p className="tnum mt-0.5 text-muted-foreground">
                    {formatCents(Math.round(point.freed * 100))}/mo freed
                  </p>
                </div>
              );
            }}
          />
          <Area
            dataKey="freed"
            type="stepAfter"
            stroke="var(--primary)"
            strokeWidth={2}
            fill="var(--primary)"
            fillOpacity={0.12}
            {...drawIn}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

type FlowPoint = {
  month: string;
  net: number;
  incomeCents: number;
  expenseCents: number;
  paymentsCents: number;
};

/**
 * Monthly net cash flow bars. Sign IS status here: shortfall months wear
 * --status-crit deliberately — the one place a series may, since negative
 * cash flow is the thing the alerts warn about.
 */
export function NetCashFlowChart({ result }: { result: ForecastResult }): ReactElement {
  const drawIn = useDrawIn();
  const data: FlowPoint[] = result.months.map((m) => ({
    month: m.month,
    net: m.netCashFlowCents / 100,
    incomeCents: m.incomeCents,
    expenseCents: m.expenseCents,
    paymentsCents: m.paymentsCents,
  }));

  if (data.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center text-center">
        <p className="text-sm text-muted-foreground">
          Add income and expenses to see monthly cash flow.
        </p>
      </div>
    );
  }

  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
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
            width={56}
          />
          <ReferenceLine y={0} stroke="var(--border)" />
          <Tooltip
            cursor={{ fill: "var(--muted-foreground)", fillOpacity: 0.08 }}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as FlowPoint | undefined;
              if (!active || !point) return null;
              const netCents = Math.round(point.net * 100);
              return (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                  <p className="font-medium">{monthLabel(point.month)}</p>
                  <div className="tnum mt-1 space-y-0.5 text-muted-foreground">
                    <p>Income {formatCents(point.incomeCents)}</p>
                    <p>Expenses −{formatCents(point.expenseCents)}</p>
                    <p>Card payments −{formatCents(point.paymentsCents)}</p>
                  </div>
                  <p className="tnum mt-1 border-t pt-1 font-medium">
                    {netCents < 0 ? "−" : "+"}
                    {formatCents(Math.abs(netCents))} net
                  </p>
                </div>
              );
            }}
          />
          <Bar dataKey="net" {...drawIn}>
            {data.map((d) => (
              <Cell
                key={d.month}
                fill={d.net < 0 ? "var(--status-crit)" : "var(--chart-2)"}
                fillOpacity={0.7}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Chronological feed of payoff events and the payment each one frees.
 * Loan endings ride along via the synthetic `loan-end-*` expense-change
 * events toPlan emits — their start month is when the cash is actually freed.
 */
export function PayoffEventFeed({
  plan,
  result,
  limit = 6,
}: {
  plan: PlanInput;
  result: ForecastResult;
  limit?: number;
}) {
  const names = new Map(plan.cards.map((c) => [c.id, c]));
  const cardEvents = result.cards.flatMap((summary) => {
    const card = names.get(summary.cardId);
    if (!card || !summary.payoffMonth || card.balanceCents === 0) return [];
    return [
      {
        month: summary.payoffMonth,
        label: `${card.name} paid off`,
        frees: card.plannedPaymentCents,
      },
    ];
  });
  const loanEvents = (plan.events ?? []).flatMap((e) => {
    if (e.kind !== "expense-change" || !e.id.startsWith("loan-end-")) return [];
    return [{ month: e.startMonth, label: e.label, frees: -e.amountCents }];
  });
  const events = [...cardEvents, ...loanEvents]
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(0, limit);

  if (events.length === 0) return null;

  return (
    <ol className="space-y-2.5">
      {events.map((e) => (
        <li key={`${e.month}-${e.label}`} className="flex items-baseline gap-3 text-sm">
          <span className="tnum w-20 shrink-0 text-xs text-muted-foreground">
            {monthLabel(e.month)}
          </span>
          <span className="min-w-0 flex-1 truncate">{e.label}</span>
          {e.frees > 0 && (
            <span className="tnum shrink-0 font-medium text-primary">
              +{formatCents(e.frees)}/mo
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
