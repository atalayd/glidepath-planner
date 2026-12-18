"use client";

import { useReducedMotion } from "motion/react";
import Link from "next/link";
import { useId, useMemo, type ReactElement, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceArea,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { IsoDate, ScheduleEvent, ScheduleInput, ScheduleResult } from "@/engine";
import { Button } from "@/components/ui/button";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Segmented } from "@/components/ui/segmented";
import { dayLabel, dayLabelLong, shortAccountName } from "@/lib/format";
import { formatCents, formatCentsWhole, formatSignedCents } from "@/lib/money";
import { eventsByDate, oldestAsOf, runwayScale } from "@/lib/runway";

export type Horizon = 30 | 60 | 90;

const HORIZON_OPTIONS = [
  { value: 30, label: <><span className="sm:hidden">30d</span><span className="hidden sm:inline">30 days</span></> },
  { value: 60, label: <><span className="sm:hidden">60d</span><span className="hidden sm:inline">60 days</span></> },
  { value: 90, label: <><span className="sm:hidden">90d</span><span className="hidden sm:inline">90 days</span></> },
] as const satisfies readonly { value: Horizon; label: ReactNode }[];

const MAX_TOOLTIP_EVENTS = 6;
const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 11 } as const;

type Row = { date: IsoDate; balance: number; balanceCents: number };

type CashRunwayProps = {
  input: ScheduleInput;
  /** Already computed for `horizon`. */
  result: ScheduleResult;
  horizon: Horizon;
  onHorizonChange: (h: Horizon) => void;
  /** Day highlighted from elsewhere on the page (the payments list). */
  hoverDate: IsoDate | null;
  onHoverDate: (date: IsoDate | null) => void;
  /** Rendered to the right of the chart on wide screens, below it on narrow ones. */
  aside: ReactNode;
};

function RunwayTooltip({
  active,
  row,
  events,
}: {
  active: boolean | undefined;
  row: Row | undefined;
  events: ScheduleEvent[];
}): ReactElement | null {
  if (!active || !row) return null;
  const shown = events.slice(0, MAX_TOOLTIP_EVENTS);
  const more = events.length - shown.length;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="font-medium">{dayLabelLong(row.date)}</p>
      <p className="mt-0.5 text-muted-foreground">
        End of day <span className="tnum text-foreground">{formatCents(row.balanceCents)}</span>
      </p>
      {shown.length > 0 && (
        <div className="mt-1.5 space-y-0.5 border-t pt-1.5">
          {shown.map((e) => (
            <p key={e.key} className="flex items-center gap-3">
              <span className="text-muted-foreground">{e.label}</span>
              <span className="tnum ml-auto">{formatSignedCents(e.cents)}</span>
            </p>
          ))}
          {more > 0 && <p className="text-muted-foreground">+{more} more</p>}
        </div>
      )}
    </div>
  );
}

function EmptyRunway(): ReactElement {
  return (
    <div className="flex h-56 flex-col items-start justify-center gap-3 sm:h-64">
      <div>
        <p className="font-medium">Nothing on the calendar yet.</p>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">
          Give your bills a paying account and a due day, and your paychecks a deposit account.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/cashflow" />}>
          Open Cash flow
        </Button>
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/debts" />}>
          Open Debts
        </Button>
      </div>
    </div>
  );
}

export function CashRunway({
  input,
  result,
  horizon,
  onHorizonChange,
  hoverDate,
  onHoverDate,
  aside,
}: CashRunwayProps): ReactElement {
  const reduced = useReducedMotion();
  const gradientId = `runway-fill-${useId().replace(/:/g, "")}`;

  const rows = useMemo<Row[]>(
    () => result.days.map((d) => ({ date: d.date, balance: d.balanceCents / 100, balanceCents: d.balanceCents })),
    [result.days],
  );
  const byDate = useMemo(() => eventsByDate(result.events), [result.events]);
  const { domain, ticks } = useMemo(() => runwayScale(result.days), [result.days]);
  const domainMin = domain[0];
  const paydays = useMemo(() => result.days.filter((d) => d.inCents > 0), [result.days]);

  const isEmpty = input.accounts.length === 0 || result.events.length === 0;
  const { lowPoint, firstNegativeDate } = result;
  const goesNegative = lowPoint.balanceCents < 0;
  const labelPaydays = horizon <= 60;
  const hoverInRange = hoverDate !== null && rows.some((r) => r.date === hoverDate);
  const asOf = oldestAsOf(input.accounts);

  const accountNames = new Map(input.accounts.map((a) => [a.id, shortAccountName(a.name)]));
  const perAccount = result.accountsToday.map((a) => ({
    id: a.accountId,
    name: accountNames.get(a.accountId) ?? a.accountId,
    cents: a.balanceCents,
  }));

  return (
    <div className="rounded-2xl border bg-card lg:grid lg:grid-cols-5">
      <div className="flex min-w-0 flex-col p-5 lg:col-span-3">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-3">
          <div>
            <p className="text-[13px] font-medium text-muted-foreground">Cash in checking</p>
            <AnimatedNumber
              value={result.todayBalanceCents}
              format={formatCents}
              className="mt-1 block text-4xl font-semibold tracking-tight"
            />
          </div>
          <Segmented
            label="Forecast horizon"
            options={HORIZON_OPTIONS}
            value={horizon}
            onChange={onHorizonChange}
          />
        </div>

        {perAccount.length > 0 && (
          <p className="mt-2 text-xs text-muted-foreground">
            <span className="tnum">
              {perAccount.map((a) => `${a.name} ${formatCents(a.cents)}`).join(" · ")}
            </span>
            {asOf !== null && <> · as of {dayLabel(asOf)}</>}
          </p>
        )}

        {isEmpty ? (
          <div className="mt-4">
            <EmptyRunway />
          </div>
        ) : (
          <>
            <p className="mt-3 text-sm">
              {firstNegativeDate !== null ? (
                <span className="font-medium text-status-crit">
                  Drops below zero {dayLabelLong(firstNegativeDate)}.
                </span>
              ) : (
                <span className="font-medium text-status-good">Stays above zero.</span>
              )}{" "}
              Lowest{" "}
              <AnimatedNumber value={lowPoint.balanceCents} format={formatCents} /> on{" "}
              {dayLabel(lowPoint.date)}.
            </p>

            <div className="relative mt-3 h-56 sm:h-64 lg:h-auto lg:min-h-64 lg:flex-1">
              <ResponsiveContainer className="absolute inset-0" width="100%" height="100%">
                <AreaChart
                  data={rows}
                  margin={{ top: labelPaydays ? 22 : 8, right: 24, bottom: 0, left: 0 }}
                  onMouseMove={(state) => {
                    if (typeof state.activeLabel === "string") onHoverDate(state.activeLabel);
                  }}
                  onMouseLeave={() => onHoverDate(null)}
                >
                  <defs>
                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--grid-hairline)" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={dayLabel}
                    tick={AXIS_TICK}
                    axisLine={{ stroke: "var(--border)" }}
                    tickLine={false}
                    interval="preserveStartEnd"
                    minTickGap={40}
                  />
                  <YAxis
                    domain={domain}
                    ticks={ticks}
                    tickFormatter={(v: number) => formatCentsWhole(v * 100)}
                    tick={AXIS_TICK}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                  />
                  <Tooltip
                    cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
                    content={({ active, payload }) => {
                      const row = payload?.[0]?.payload as Row | undefined;
                      return (
                        <RunwayTooltip
                          active={active}
                          row={row}
                          events={row ? (byDate.get(row.date) ?? []) : []}
                        />
                      );
                    }}
                  />

                  {goesNegative && (
                    <>
                      <ReferenceArea
                        y1={domainMin}
                        y2={0}
                        fill="var(--status-crit)"
                        fillOpacity={0.07}
                        stroke="none"
                      />
                      <ReferenceLine
                        y={0}
                        stroke="var(--status-crit)"
                        strokeDasharray="3 3"
                        strokeOpacity={0.7}
                      />
                    </>
                  )}

                  {paydays.map((d) => (
                    <ReferenceLine
                      key={d.date}
                      x={d.date}
                      stroke="var(--primary)"
                      strokeOpacity={0.35}
                      strokeDasharray="2 4"
                      {...(labelPaydays && {
                        label: {
                          value: `+${formatCentsWhole(d.inCents)}`,
                          position: "top",
                          fill: "var(--primary)",
                          fontSize: 10,
                        },
                      })}
                    />
                  ))}

                  {hoverInRange && (
                    <ReferenceLine x={hoverDate} stroke="var(--muted-foreground)" strokeWidth={1} />
                  )}

                  <Area
                    type="stepAfter"
                    dataKey="balance"
                    stroke="var(--primary)"
                    strokeWidth={2}
                    fill={`url(#${gradientId})`}
                    baseValue={goesNegative ? 0 : "dataMin"}
                    isAnimationActive={!reduced}
                    animationDuration={700}
                    animationEasing="ease-out"
                  />

                  <ReferenceDot
                    x={lowPoint.date}
                    y={lowPoint.balanceCents / 100}
                    r={4}
                    fill="var(--card)"
                    stroke={goesNegative ? "var(--status-crit)" : "var(--foreground)"}
                    strokeWidth={2}
                    label={{
                      value: formatCentsWhole(lowPoint.balanceCents),
                      position: "bottom",
                      fill: goesNegative ? "var(--status-crit)" : "var(--foreground)",
                      fontSize: 10,
                    }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </div>

      <div className="min-w-0 border-t p-5 lg:col-span-2 lg:border-t-0 lg:border-l">{aside}</div>
    </div>
  );
}
