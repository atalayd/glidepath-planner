import { describe, expect, it } from "vitest";
import type {
  ScheduleDay,
  ScheduleEvent,
  ScheduleResult,
  TransferAdvice,
} from "@/engine/schedule";
import { isoAddDays } from "@/engine/day";
import { buildAgenda, unscheduledTotalCents } from "@/lib/agenda";

const TODAY = "2026-12-05";

const event = (over: Partial<ScheduleEvent> & { date: string }): ScheduleEvent => ({
  key: `item:${over.date}`,
  itemId: "item",
  label: "Item",
  kind: "expense",
  accountId: "a",
  cents: -100_00,
  past: false,
  estimated: false,
  balanceAfterCents: 0,
  ...over,
});

const transfer = (over: Partial<TransferAdvice> = {}): TransferAdvice => ({
  date: TODAY,
  fromAccountId: "a",
  toAccountId: "b",
  cents: 200_00,
  shortCents: 0,
  firstShortDate: TODAY,
  firstShortLabel: "Item",
  coversThrough: "2026-12-20",
  overdrawn: false,
  tight: false,
  ...over,
});

const days = (count: number): ScheduleDay[] =>
  Array.from({ length: count }, (_, i) => ({
    date: isoAddDays(TODAY, i),
    inCents: 0,
    outCents: 0,
    balanceCents: 0,
  }));

const result = (
  events: ScheduleEvent[],
  over: Partial<ScheduleResult> = {},
): ScheduleResult => ({
  events,
  days: days(30),
  todayBalanceCents: 0,
  accountsToday: [],
  lowPoint: { date: TODAY, balanceCents: 0 },
  firstNegativeDate: null,
  transfers: [],
  unscheduled: [],
  ...over,
});

const ALL = { accountId: null, kind: "all" } as const;

describe("buildAgenda buckets", () => {
  it("splits at 7-day boundaries starting today", () => {
    const agenda = buildAgenda(
      result([
        event({ date: "2026-12-05", key: "1" }),
        event({ date: "2026-12-11", key: "2" }),
        event({ date: "2026-12-12", key: "3" }),
        event({ date: "2026-12-18", key: "4" }),
        event({ date: "2026-12-19", key: "5" }),
      ]),
      TODAY,
      ALL,
    );
    expect(agenda.groups.map((g) => [g.id, g.from, g.to, g.rows.length])).toEqual([
      ["2026-12-05", "2026-12-05", "2026-12-11", 2],
      ["2026-12-12", "2026-12-12", "2026-12-18", 2],
      ["2026-12-19", "2026-12-19", "2026-12-25", 1],
    ]);
  });

  it("labels the first bucket and ranges after it", () => {
    const agenda = buildAgenda(
      result([event({ date: "2026-12-05" }), event({ date: "2026-12-14" })]),
      TODAY,
      ALL,
    );
    expect(agenda.groups.map((g) => g.label)).toEqual(["Next 7 days", "Dec 12 – Dec 18"]);
  });

  it("omits empty buckets", () => {
    const agenda = buildAgenda(result([event({ date: "2026-12-26" })]), TODAY, ALL);
    expect(agenda.groups).toHaveLength(1);
    expect(agenda.groups[0]?.from).toBe("2026-12-26");
  });

  it("returns no groups when there are no days", () => {
    const agenda = buildAgenda(result([event({ date: "2026-12-06" })], { days: [] }), TODAY, ALL);
    expect(agenda.groups).toEqual([]);
  });

  it("totals in and out per group and overall", () => {
    const agenda = buildAgenda(
      result([
        event({ date: "2026-12-06", kind: "income", cents: 1_000_00 }),
        event({ date: "2026-12-07", cents: -300_00 }),
        event({ date: "2026-12-13", cents: -50_00 }),
      ]),
      TODAY,
      ALL,
    );
    expect(agenda.groups.map((g) => [g.inCents, g.outCents])).toEqual([
      [1_000_00, 300_00],
      [0, 50_00],
    ]);
    expect([agenda.inCents, agenda.outCents]).toEqual([1_000_00, 350_00]);
  });

  it("reports a week with only income as zero out, never negative zero", () => {
    const agenda = buildAgenda(
      result([event({ date: "2026-12-06", kind: "income", cents: 1_000_00 })]),
      TODAY,
      ALL,
    );
    expect(Object.is(agenda.groups[0]?.outCents, 0)).toBe(true);
  });
});

describe("buildAgenda row order", () => {
  it("puts income, then transfers, then outflows within a date", () => {
    const agenda = buildAgenda(
      result(
        [
          event({ date: TODAY, key: "out1", cents: -10_00 }),
          event({ date: TODAY, key: "in1", kind: "income", cents: 500_00 }),
          event({ date: TODAY, key: "out2", cents: -20_00 }),
          event({ date: "2026-12-04", key: "earlier-bucket-ignored", past: true }),
        ],
        { transfers: [transfer()] },
      ),
      TODAY,
      ALL,
    );
    const order = agenda.groups[0]?.rows.map((r) =>
      r.type === "transfer" ? "transfer" : r.event.key,
    );
    expect(order).toEqual(["in1", "transfer", "out1", "out2"]);
  });

  it("sorts by date first", () => {
    const agenda = buildAgenda(
      result([
        event({ date: "2026-12-08", key: "late" }),
        event({ date: "2026-12-06", key: "early" }),
      ]),
      TODAY,
      ALL,
    );
    expect(agenda.groups[0]?.rows.map((r) => (r.type === "event" ? r.event.key : ""))).toEqual([
      "early",
      "late",
    ]);
  });
});

describe("buildAgenda filters", () => {
  const events = [
    event({ date: "2026-12-06", key: "a-out", accountId: "a" }),
    event({ date: "2026-12-06", key: "b-out", accountId: "b" }),
    event({ date: "2026-12-07", key: "b-in", accountId: "b", kind: "income", cents: 900_00 }),
  ];
  const keys = (r: ReturnType<typeof buildAgenda>): string[] =>
    r.groups.flatMap((g) => g.rows.flatMap((row) => (row.type === "event" ? [row.event.key] : [])));

  it("filters by account", () => {
    const agenda = buildAgenda(result(events), TODAY, { accountId: "b", kind: "all" });
    expect(keys(agenda)).toEqual(["b-out", "b-in"]);
  });

  it("keeps only income for Money in", () => {
    const agenda = buildAgenda(result(events), TODAY, { accountId: null, kind: "income" });
    expect(keys(agenda)).toEqual(["b-in"]);
  });

  it("combines account and income filters", () => {
    expect(
      keys(buildAgenda(result(events), TODAY, { accountId: "a", kind: "income" })),
    ).toEqual([]);
  });
});

describe("buildAgenda transfers", () => {
  const withTransfer = result([event({ date: "2026-12-06" })], { transfers: [transfer()] });
  const transferRows = (r: ReturnType<typeof buildAgenda>): number =>
    r.groups.flatMap((g) => g.rows).filter((row) => row.type === "transfer").length;

  it("places a transfer in its date's bucket without counting it in totals", () => {
    const agenda = buildAgenda(withTransfer, TODAY, ALL);
    expect(transferRows(agenda)).toBe(1);
    expect(agenda.outCents).toBe(100_00);
    expect(agenda.inCents).toBe(0);
  });

  it("shows a transfer for either of its accounts, hides it for others", () => {
    expect(transferRows(buildAgenda(withTransfer, TODAY, { accountId: "a", kind: "all" }))).toBe(1);
    expect(transferRows(buildAgenda(withTransfer, TODAY, { accountId: "b", kind: "all" }))).toBe(1);
    expect(transferRows(buildAgenda(withTransfer, TODAY, { accountId: "c", kind: "all" }))).toBe(0);
  });

  it("merges a short transfer and its payday partner into one row on the later date", () => {
    const pair = result([], {
      transfers: [
        transfer({ cents: 100_00, shortCents: 2_000_00, firstShortDate: "2026-12-07", firstShortLabel: "Mortgage" }),
        transfer({ date: "2026-12-07", cents: 3_000_00 }),
      ],
    });
    const rows = buildAgenda(pair, TODAY, ALL)
      .groups.flatMap((g) => g.rows)
      .filter((row) => row.type === "transfer");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.date).toBe("2026-12-07");
    expect(rows[0]?.type === "transfer" && rows[0].transfer.cents).toBe(3_100_00);
  });

  it("hides transfers under Money in and skips zero-amount transfers", () => {
    expect(transferRows(buildAgenda(withTransfer, TODAY, { accountId: null, kind: "income" }))).toBe(0);
    const zero = result([], { transfers: [transfer({ cents: 0 })] });
    expect(buildAgenda(zero, TODAY, ALL).groups).toEqual([]);
  });

  it("shows a zero-amount transfer that is still short", () => {
    const short = result([], { transfers: [transfer({ cents: 0, shortCents: 150_00 })] });
    expect(transferRows(buildAgenda(short, TODAY, ALL))).toBe(1);
  });
});

describe("buildAgenda assumed events", () => {
  const events = [
    event({ date: "2026-12-02", key: "p1", past: true, cents: -40_00 }),
    event({ date: "2026-12-03", key: "p2", past: true, kind: "income", cents: 100_00, accountId: "b" }),
    event({ date: "2026-12-06", key: "future" }),
  ];

  it("collects past events and their net, outside the buckets", () => {
    const agenda = buildAgenda(result(events), TODAY, ALL);
    expect(agenda.assumed.map((e) => e.key)).toEqual(["p1", "p2"]);
    expect(agenda.assumedNetCents).toBe(60_00);
    expect(agenda.groups).toHaveLength(1);
  });

  it("applies the filter to assumed events", () => {
    const agenda = buildAgenda(result(events), TODAY, { accountId: "b", kind: "all" });
    expect(agenda.assumed.map((e) => e.key)).toEqual(["p2"]);
    expect(agenda.assumedNetCents).toBe(100_00);
  });
});

describe("unscheduledTotalCents", () => {
  it("sums monthly amounts going out and ignores income", () => {
    const r = result([], {
      unscheduled: [
        { itemId: "x", label: "X", kind: "expense", amountCents: 25_00, reason: "no-date" },
        { itemId: "y", label: "Y", kind: "debt", amountCents: 75_00, reason: "no-account" },
        { itemId: "z", label: "Z", kind: "income", amountCents: 900_00, reason: "no-date" },
      ],
    });
    expect(unscheduledTotalCents(r)).toBe(100_00);
    expect(unscheduledTotalCents(result([]))).toBe(0);
  });
});
