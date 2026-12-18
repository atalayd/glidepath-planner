import { isoAddDays, isoMonth, isoOnDay } from "./day";
import { ymFromIndex, ymIndex } from "./month";
import type { Cents, YearMonth } from "./types";

/** Absolute calendar day, e.g. "2026-12-07". The engine never sees Date objects. */
export type IsoDate = string;

export type ScheduleAccount = {
  id: string;
  name: string;
  balanceCents: Cents;
  /** Day the balance was read. Anything dated on or before it is already inside the balance. */
  asOf: IsoDate;
};

export type ScheduleItemKind = "income" | "debt" | "expense";

export type ScheduleItem = {
  id: string;
  label: string;
  kind: ScheduleItemKind;
  /** Account the money leaves (debt, expense) or enters (income). null = cannot be scheduled. */
  accountId: string | null;
  /** Usual amount per occurrence, always positive. */
  amountCents: Cents;
  /** Day of month 1–31, clamped to the month's length. null = unscheduled unless nextDue is set. */
  dueDay: number | null;
  /**
   * Known next occurrence. Replaces the recurring occurrence of its month and any earlier one,
   * and is honoured even outside firstMonth/lastMonth.
   */
  nextDue: { date: IsoDate; amountCents: Cents } | null;
  /** Debt only: balance still owed. Payments are capped by it and stop at zero. null = no cap. */
  remainingCents: Cents | null;
  /**
   * Debt only: a card paid in full every month. A nextDue is the statement and is paid exactly.
   * The occurrence after it pays what is left of the balance or amountCents, whichever is larger,
   * because that cycle is still open. Without a nextDue the first occurrence pays the whole known
   * balance. Later occurrences pay amountCents as a typical-month estimate.
   */
  payInFull: boolean;
  /** Inclusive month window; null = open-ended. */
  firstMonth: YearMonth | null;
  lastMonth: YearMonth | null;
};

export type ScheduleInput = {
  today: IsoDate;
  /** Events are generated through today + horizonDays, inclusive. */
  horizonDays: number;
  accounts: ScheduleAccount[];
  items: ScheduleItem[];
  /** Account paychecks land in; transfers are advised out of it. null = no transfer advice. */
  fundingAccountId: string | null;
};

export type ScheduleEvent = {
  /** `${itemId}:${date}` */
  key: string;
  date: IsoDate;
  itemId: string;
  label: string;
  kind: ScheduleItemKind;
  accountId: string;
  /** Signed: positive = money in, negative = money out. */
  cents: Cents;
  /** Dated before today: assumed to have happened since the account balance was read. */
  past: boolean;
  /** A typical-month estimate rather than a known balance or fixed payment. */
  estimated: boolean;
  /** Combined balance of all accounts right after this event. */
  balanceAfterCents: Cents;
};

/** One entry per day from today through the horizon end. */
export type ScheduleDay = {
  date: IsoDate;
  inCents: Cents;
  /** Positive number. */
  outCents: Cents;
  /** Combined end-of-day balance. */
  balanceCents: Cents;
};

export type TransferAdvice = {
  /** Day to move the money: today or a payday. */
  date: IsoDate;
  fromAccountId: string;
  toAccountId: string;
  /** Amount to move: what is needed, limited to what the funding account can spare. */
  cents: Cents;
  /** Part of the need the funding account cannot cover on that day. */
  shortCents: Cents;
  /** First day the receiving account would drop below zero without this transfer. */
  firstShortDate: IsoDate;
  /** Label of the payment that takes it below zero; the account's name when overdrawn. */
  firstShortLabel: string;
  /** The receiving account is already below zero on `date`, before any payment in the window. */
  overdrawn: boolean;
  /** Bills are covered through this day (the next payday, or the horizon end). */
  coversThrough: IsoDate;
  /** firstShortDate === date: the money has to move the same day it arrives. */
  tight: boolean;
};

export type UnscheduledItem = {
  itemId: string;
  label: string;
  kind: ScheduleItemKind;
  amountCents: Cents;
  reason: "no-date" | "no-account";
};

export type ScheduleResult = {
  /** Sorted by date; within a day incomes first, then by label. Includes past (assumed) events. */
  events: ScheduleEvent[];
  days: ScheduleDay[];
  /** Combined balance at the start of today, after the past (assumed) events. */
  todayBalanceCents: Cents;
  accountsToday: { accountId: string; balanceCents: Cents }[];
  /** Lowest combined end-of-day balance in the horizon; earliest day wins ties. */
  lowPoint: { date: IsoDate; balanceCents: Cents };
  /** First day the combined end-of-day balance is below zero. */
  firstNegativeDate: IsoDate | null;
  transfers: TransferAdvice[];
  unscheduled: UnscheduledItem[];
};


type Occurrence = { date: IsoDate; baseCents: Cents; isNext: boolean };

type Payment = { date: IsoDate; cents: Cents; estimated: boolean };

type RawEvent = Omit<ScheduleEvent, "balanceAfterCents">;

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

function occurrencesOf(
  item: ScheduleItem,
  asOf: IsoDate,
  horizonEnd: IsoDate,
  validNext: ScheduleItem["nextDue"],
): Occurrence[] {
  const found: Occurrence[] = [];

  if (item.dueDay !== null) {
    const firstIdx = item.firstMonth === null ? -Infinity : ymIndex(item.firstMonth);
    const lastIdx = item.lastMonth === null ? Infinity : ymIndex(item.lastMonth);
    const suppressedThrough = validNext === null ? -Infinity : ymIndex(isoMonth(validNext.date));
    const from = ymIndex(isoMonth(asOf));
    const to = ymIndex(isoMonth(horizonEnd));
    for (let idx = from; idx <= to; idx += 1) {
      const date = isoOnDay(ymFromIndex(idx), item.dueDay);
      const inWindow = date > asOf && date <= horizonEnd;
      if (inWindow && idx >= firstIdx && idx <= lastIdx && idx > suppressedThrough) {
        found.push({ date, baseCents: item.amountCents, isNext: false });
      }
    }
  }

  if (validNext !== null && validNext.date <= horizonEnd) {
    found.push({ date: validNext.date, baseCents: validNext.amountCents, isNext: true });
  }
  return found.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

function paymentsOf(item: ScheduleItem, occurrences: Occurrence[]): Payment[] {
  if (item.kind !== "debt") {
    return occurrences.map((o) => ({ date: o.date, cents: o.baseCents, estimated: false }));
  }

  let remaining = item.remainingCents;
  let afterStatement = false;
  const payments: Payment[] = [];
  for (const o of occurrences) {
    if (item.payInFull) {
      const known = remaining ?? 0;
      if (o.isNext) {
        // The stored balance can be older than the statement, so it must not cap this payment.
        remaining = Math.max(0, known - o.baseCents);
        afterStatement = true;
        payments.push({ date: o.date, cents: o.baseCents, estimated: false });
      } else if (afterStatement) {
        afterStatement = false;
        remaining = 0;
        payments.push({
          date: o.date,
          cents: Math.max(known, item.amountCents),
          estimated: item.amountCents > known,
        });
      } else if (known > 0) {
        remaining = 0;
        payments.push({ date: o.date, cents: known, estimated: false });
      } else {
        payments.push({ date: o.date, cents: item.amountCents, estimated: true });
      }
    } else if (remaining === null) {
      payments.push({ date: o.date, cents: o.baseCents, estimated: false });
    } else {
      const pay = Math.min(o.baseCents, remaining);
      remaining -= pay;
      payments.push({ date: o.date, cents: pay, estimated: false });
    }
  }
  return payments.filter((p) => p.cents > 0);
}

function compareEvents(a: RawEvent, b: RawEvent): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const aRank = a.kind === "income" ? 0 : 1;
  const bRank = b.kind === "income" ? 0 : 1;
  if (aRank !== bRank) return aRank - bRank;
  if (a.label !== b.label) return a.label < b.label ? -1 : 1;
  if (a.itemId !== b.itemId) return a.itemId < b.itemId ? -1 : 1;
  return 0;
}

function adviseTransfers(
  today: IsoDate,
  horizonEnd: IsoDate,
  accounts: ScheduleAccount[],
  fundingAccountId: string | null,
  accountsToday: { accountId: string; balanceCents: Cents }[],
  future: ScheduleEvent[],
): TransferAdvice[] {
  if (fundingAccountId === null || !accounts.some((a) => a.id === fundingAccountId)) return [];
  if (accounts.length < 2) return [];

  const bal = new Map(accountsToday.map((a) => [a.accountId, a.balanceCents]));
  const applied = future.map(() => false);
  const paydays = [
    ...new Set(
      future
        .filter((e) => e.kind === "income" && e.accountId === fundingAccountId && e.date > today)
        .map((e) => e.date),
    ),
  ].sort();
  const fundingDays = [today, ...paydays];
  const transfers: TransferAdvice[] = [];

  fundingDays.forEach((dk, k) => {
    const windowEnd = fundingDays[k + 1] ?? horizonEnd;
    const isLast = k === fundingDays.length - 1;
    const apply = (idx: number, event: ScheduleEvent): void => {
      applied[idx] = true;
      bal.set(event.accountId, (bal.get(event.accountId) ?? 0) + event.cents);
    };

    future.forEach((e, idx) => {
      if (!applied[idx] && (e.date < dk || (e.date === dk && e.kind === "income"))) apply(idx, e);
    });

    const needs = accounts
      .filter((x) => x.id !== fundingAccountId)
      .flatMap((x, order) => {
        let running = bal.get(x.id) ?? 0;
        const overdrawn = running < 0;
        let lowest = running;
        let firstShort: { date: IsoDate; label: string } | null = overdrawn
          ? { date: dk, label: x.name }
          : null;
        for (const [idx, e] of future.entries()) {
          if (applied[idx] || e.accountId !== x.id || e.date < dk || e.date > windowEnd) continue;
          running += e.cents;
          lowest = Math.min(lowest, running);
          if (running < 0 && firstShort === null) firstShort = { date: e.date, label: e.label };
        }
        const short = firstShort;
        if (short === null) return [];
        return [{ accountId: x.id, order, need: -lowest, short, overdrawn }];
      })
      .sort((a, b) => (a.short.date < b.short.date ? -1 : a.short.date > b.short.date ? 1 : a.order - b.order));

    const reserve = sum(
      future
        .filter(
          (e, idx) =>
            !applied[idx] &&
            e.accountId === fundingAccountId &&
            e.cents < 0 &&
            e.date >= dk &&
            (isLast ? e.date <= horizonEnd : e.date < windowEnd),
        )
        .map((e) => -e.cents),
    );
    let spare = Math.max(0, (bal.get(fundingAccountId) ?? 0) - reserve);

    for (const n of needs) {
      const cents = Math.min(n.need, spare);
      spare -= cents;
      transfers.push({
        date: dk,
        fromAccountId: fundingAccountId,
        toAccountId: n.accountId,
        cents,
        shortCents: n.need - cents,
        firstShortDate: n.short.date,
        firstShortLabel: n.short.label,
        overdrawn: n.overdrawn,
        coversThrough: windowEnd,
        tight: n.short.date === dk,
      });
      bal.set(fundingAccountId, (bal.get(fundingAccountId) ?? 0) - cents);
      bal.set(n.accountId, (bal.get(n.accountId) ?? 0) + cents);
    }
  });
  return transfers;
}

export function buildSchedule(input: ScheduleInput): ScheduleResult {
  const { today, accounts, items } = input;
  const horizonEnd = isoAddDays(today, input.horizonDays);
  const accountById = new Map(accounts.map((a) => [a.id, a]));

  const unscheduled: UnscheduledItem[] = [];
  const raw: RawEvent[] = [];
  for (const item of items) {
    const account = item.accountId === null ? undefined : accountById.get(item.accountId);
    // A balance cannot have been read in the future; a later date is a timezone slip.
    const asOf = account && account.asOf < today ? account.asOf : today;
    const validNext = account && item.nextDue && item.nextDue.date <= asOf ? null : item.nextDue;
    if (account === undefined || (item.dueDay === null && validNext === null)) {
      const amountCents = Math.max(
        item.amountCents,
        validNext?.amountCents ?? (item.payInFull ? item.remainingCents ?? 0 : 0),
      );
      if (amountCents > 0) {
        unscheduled.push({
          itemId: item.id,
          label: item.label,
          kind: item.kind,
          amountCents,
          reason: account === undefined ? "no-account" : "no-date",
        });
      }
      continue;
    }
    const sign = item.kind === "income" ? 1 : -1;
    for (const p of paymentsOf(item, occurrencesOf(item, asOf, horizonEnd, validNext))) {
      if (p.cents === 0) continue;
      raw.push({
        key: `${item.id}:${p.date}`,
        date: p.date,
        itemId: item.id,
        label: item.label,
        kind: item.kind,
        accountId: account.id,
        cents: sign * p.cents,
        past: p.date < today,
        estimated: p.estimated,
      });
    }
  }
  raw.sort(compareEvents);

  let running = sum(accounts.map((a) => a.balanceCents));
  const events: ScheduleEvent[] = raw.map((e) => {
    running += e.cents;
    return { ...e, balanceAfterCents: running };
  });

  const accountsToday = accounts.map((a) => ({
    accountId: a.id,
    balanceCents:
      a.balanceCents + sum(events.filter((e) => e.past && e.accountId === a.id).map((e) => e.cents)),
  }));
  const todayBalanceCents = sum(accountsToday.map((a) => a.balanceCents));

  const future = events.filter((e) => !e.past);
  const days: ScheduleDay[] = [];
  let dayBalance = todayBalanceCents;
  for (let offset = 0; offset <= input.horizonDays; offset += 1) {
    const date = isoAddDays(today, offset);
    const dayEvents = future.filter((e) => e.date === date);
    const inCents = sum(dayEvents.filter((e) => e.cents > 0).map((e) => e.cents));
    const outCents = sum(dayEvents.filter((e) => e.cents < 0).map((e) => -e.cents));
    dayBalance += inCents - outCents;
    days.push({ date, inCents, outCents, balanceCents: dayBalance });
  }

  const first = days[0] ?? { date: today, balanceCents: todayBalanceCents };
  const lowPoint = days.reduce(
    (low, d) => (d.balanceCents < low.balanceCents ? { date: d.date, balanceCents: d.balanceCents } : low),
    { date: first.date, balanceCents: first.balanceCents },
  );

  return {
    events,
    days,
    todayBalanceCents,
    accountsToday,
    lowPoint,
    firstNegativeDate: days.find((d) => d.balanceCents < 0)?.date ?? null,
    transfers: adviseTransfers(today, horizonEnd, accounts, input.fundingAccountId, accountsToday, future),
    unscheduled,
  };
}
