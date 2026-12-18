import type { Cents, YearMonth } from "@/engine";
import type { CheckinTxn } from "@/lib/schemas";

export type Verdict = CheckinTxn["verdict"];

export type ReasonTotal = {
  reason: string;
  /** Share of this reason counted under the verdict. */
  cents: Cents;
  /** Everything spent under the reason (differs from `cents` only for capped reasons). */
  spentCents: Cents;
  capCents: Cents | null;
  count: number;
};

export type VerdictSplit = Record<Verdict, { cents: Cents; reasons: ReasonTotal[] }>;

export type Total = { key: string; cents: Cents; count: number };

export type PacePoint = {
  day: number;
  dayCents: Cents;
  cumulativeCents: Cents;
  planCents: Cents;
  realisticCents: Cents;
};

export type BalancePoint = {
  day: number;
  balanceCents: Cents;
  events: { label: string; cents: Cents }[];
};

export function sumCents(txns: readonly CheckinTxn[]): Cents {
  return txns.reduce((s, t) => s + t.amountCents, 0);
}

/** Net totals per key, biggest first. */
export function totalsBy(
  txns: readonly CheckinTxn[],
  keyOf: (t: CheckinTxn) => string,
): Total[] {
  const totals = new Map<string, Total>();
  for (const t of txns) {
    const key = keyOf(t);
    const total = totals.get(key) ?? { key, cents: 0, count: 0 };
    total.cents += t.amountCents;
    total.count += 1;
    totals.set(key, total);
  }
  return [...totals.values()].sort((a, b) => b.cents - a.cents);
}

/**
 * Needed / one-off / could-cut. A capped "need" reason (e.g. family dining up
 * to $150) counts as needed up to its cap; the overflow lands in could-cut.
 */
export function splitByVerdict(
  txns: readonly CheckinTxn[],
  caps: readonly { reason: string; capCents: Cents }[],
): VerdictSplit {
  const capOf = new Map(caps.map((c) => [c.reason, c.capCents]));
  const split: VerdictSplit = {
    need: { cents: 0, reasons: [] },
    oneoff: { cents: 0, reasons: [] },
    cut: { cents: 0, reasons: [] },
  };
  const add = (verdict: Verdict, entry: ReasonTotal): void => {
    split[verdict].cents += entry.cents;
    split[verdict].reasons.push(entry);
  };

  const groups = new Map<string, { verdict: Verdict; reason: string; cents: Cents; count: number }>();
  for (const t of txns) {
    const id = `${t.verdict}\u0000${t.reason}`;
    const group = groups.get(id) ?? { verdict: t.verdict, reason: t.reason, cents: 0, count: 0 };
    group.cents += t.amountCents;
    group.count += 1;
    groups.set(id, group);
  }

  for (const { verdict, reason, cents, count } of groups.values()) {
    const cap = verdict === "need" ? capOf.get(reason) : undefined;
    if (cap === undefined) {
      add(verdict, { reason, cents, spentCents: cents, capCents: null, count });
      continue;
    }
    const needed = Math.min(cents, cap);
    add("need", { reason, cents: needed, spentCents: cents, capCents: cap, count });
    if (cents > cap) {
      add("cut", { reason, cents: cents - cap, spentCents: cents, capCents: cap, count });
    }
  }

  for (const v of Object.values(split)) v.reasons.sort((a, b) => b.cents - a.cents);
  return split;
}

function daysInMonth(month: YearMonth): number {
  const [year, mon] = month.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, mon ?? 1, 0)).getUTCDate();
}

/** Day-by-day cumulative spending against straight-line plan and realistic budgets. */
export function spendingPace(
  txns: readonly CheckinTxn[],
  month: YearMonth,
  planCents: Cents,
  realisticCents: Cents,
): PacePoint[] {
  const days = daysInMonth(month);
  const byDay = new Array<number>(days + 1).fill(0);
  for (const t of txns) {
    if (!t.date.startsWith(month)) continue;
    const day = Number(t.date.slice(8, 10));
    byDay[day] = (byDay[day] ?? 0) + t.amountCents;
  }
  const points: PacePoint[] = [];
  let cumulative = 0;
  for (let day = 1; day <= days; day++) {
    const dayCents = byDay[day] ?? 0;
    cumulative += dayCents;
    points.push({
      day,
      dayCents,
      cumulativeCents: cumulative,
      planCents: Math.round((planCents * day) / days),
      realisticCents: Math.round((realisticCents * day) / days),
    });
  }
  return points;
}

/** End-of-day balances from a start figure and dated in/out events; day 0 = today. */
export function runningBalance(
  startCents: Cents,
  events: readonly { day: number; label: string; cents: Cents }[],
): { points: BalancePoint[]; low: BalancePoint; endCents: Cents } {
  const start: BalancePoint = { day: 0, balanceCents: startCents, events: [] };
  const points: BalancePoint[] = [start];
  let balance = startCents;
  const sorted = [...events].sort((a, b) => a.day - b.day);
  for (const e of sorted) {
    balance += e.cents;
    const last = points[points.length - 1];
    if (last && last.day === e.day) {
      last.balanceCents = balance;
      last.events.push({ label: e.label, cents: e.cents });
    } else {
      points.push({ day: e.day, balanceCents: balance, events: [{ label: e.label, cents: e.cents }] });
    }
  }
  const low = points.reduce((lo, p) => (p.balanceCents < lo.balanceCents ? p : lo), start);
  return { points, low, endCents: balance };
}

/** Headline facts for the spending explorer; refunds are left out of counts. */
export function quickFacts(
  txns: readonly CheckinTxn[],
  smallUnderCents: Cents,
): { count: number; totalCents: Cents; smallCount: number; smallCents: Cents } {
  const purchases = txns.filter((t) => t.amountCents > 0);
  const small = purchases.filter((t) => t.amountCents < smallUnderCents);
  return {
    count: purchases.length,
    totalCents: sumCents(txns),
    smallCount: small.length,
    smallCents: sumCents(small),
  };
}
