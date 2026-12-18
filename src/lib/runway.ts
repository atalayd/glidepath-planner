import type { IsoDate, ScheduleAccount, ScheduleDay, ScheduleEvent } from "@/engine";

/** Future events grouped by day, in the order the engine emitted them. */
export function eventsByDate(events: ScheduleEvent[]): Map<IsoDate, ScheduleEvent[]> {
  const byDate = new Map<IsoDate, ScheduleEvent[]>();
  for (const event of events) {
    if (event.past) continue;
    const list = byDate.get(event.date);
    if (list) list.push(event);
    else byDate.set(event.date, [event]);
  }
  return byDate;
}

/** Oldest balance-read day across accounts; null when there are none. */
export function oldestAsOf(accounts: ScheduleAccount[]): IsoDate | null {
  return accounts.map((a) => a.asOf).sort()[0] ?? null;
}

const STEP_MANTISSAS = [1, 2, 2.5, 5] as const;
const MAX_TICKS = 7;
const MIN_RANGE = 100;

type Axis = { domain: [number, number]; ticks: number[] };

function axisFor(low: number, high: number, step: number): Axis {
  const bottom = low >= 0 ? 0 : Math.floor(low / step) * step;
  let top = Math.ceil(high / step) * step;
  if (top - high < step * 0.1) top += step;
  const count = Math.round((top - bottom) / step);
  const ticks = Array.from({ length: count + 1 }, (_, i) => bottom + i * step);
  return { domain: [bottom, top], ticks };
}

/**
 * Y axis in dollars on round numbers: the smallest "nice" step that fits in 7 ticks (4 or more
 * for any real range), zero always a tick, and a spare step on top for the payday labels.
 */
export function runwayScale(days: ScheduleDay[]): Axis {
  if (days.length === 0) return { domain: [0, 100], ticks: [0, 25, 50, 75, 100] };
  const balances = days.map((d) => d.balanceCents / 100);
  const low = Math.min(...balances);
  // Zero stays in range (zero line, shortfall shading) and a flat series still gets a $100 axis.
  const high = Math.max(...balances, 0, Math.min(low, 0) + MIN_RANGE);
  const span = Math.max(high - Math.min(low, 0), 1);
  const magnitude = 10 ** Math.floor(Math.log10(span));

  for (const base of [magnitude / 10, magnitude, magnitude * 10]) {
    for (const mantissa of STEP_MANTISSAS) {
      const axis = axisFor(low, high, mantissa * base);
      if (axis.ticks.length <= MAX_TICKS) return axis;
    }
  }
  return axisFor(low, high, span);
}
