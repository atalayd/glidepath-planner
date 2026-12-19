import { describe, expect, it } from "vitest";
import { buildSchedule } from "./schedule";
import type { ScheduleAccount, ScheduleInput, ScheduleItem } from "./schedule";

const account = (over: Partial<ScheduleAccount> = {}): ScheduleAccount => ({
  id: "chk",
  name: "Checking",
  balanceCents: 1_000_00,
  asOf: "2026-01-10",
  ...over,
});

const item = (over: Partial<ScheduleItem> & { id: string }): ScheduleItem => ({
  label: over.id,
  kind: "expense",
  accountId: "chk",
  amountCents: 100_00,
  dueDay: null,
  nextDue: null,
  remainingCents: null,
  payInFull: false,
  firstMonth: null,
  lastMonth: null,
  ...over,
});

const input = (over: Partial<ScheduleInput> = {}): ScheduleInput => ({
  today: "2026-01-10",
  horizonDays: 30,
  accounts: [account()],
  items: [],
  fundingAccountId: null,
  ...over,
});

const dates = (result: ReturnType<typeof buildSchedule>): string[] =>
  result.events.map((e) => e.date);

describe("buildSchedule: occurrences", () => {
  it("generates recurring dates across months, excluding the asOf day itself", () => {
    const result = buildSchedule(
      input({ horizonDays: 90, items: [item({ id: "Rent", dueDay: 1 })] }),
    );
    expect(dates(result)).toEqual(["2026-02-01", "2026-03-01", "2026-04-01"]);
  });

  it("clamps dueDay 31 in short months", () => {
    const feb = buildSchedule(
      input({ horizonDays: 60, items: [item({ id: "Rent", dueDay: 31 })] }),
    );
    expect(dates(feb)).toEqual(["2026-01-31", "2026-02-28"]);

    const apr = buildSchedule(
      input({
        today: "2026-03-10",
        horizonDays: 60,
        accounts: [account({ asOf: "2026-03-10" })],
        items: [item({ id: "Rent", dueDay: 31 })],
      }),
    );
    expect(dates(apr)).toEqual(["2026-03-31", "2026-04-30"]);

    const leap = buildSchedule(
      input({
        today: "2028-02-01",
        horizonDays: 30,
        accounts: [account({ asOf: "2028-02-01" })],
        items: [item({ id: "Rent", dueDay: 31 })],
      }),
    );
    expect(dates(leap)).toEqual(["2028-02-29"]);
  });

  it("excludes a date equal to asOf and includes the day after", () => {
    const onAsOf = buildSchedule(
      input({ horizonDays: 40, items: [item({ id: "Rent", dueDay: 10 })] }),
    );
    expect(dates(onAsOf)).toEqual(["2026-02-10"]);

    const dayAfter = buildSchedule(
      input({ horizonDays: 5, items: [item({ id: "Rent", dueDay: 11 })] }),
    );
    expect(dates(dayAfter)).toEqual(["2026-01-11"]);
  });

  it("includes the horizon end day and excludes the day after", () => {
    const result = buildSchedule(
      input({
        horizonDays: 10,
        items: [item({ id: "A", dueDay: 20 }), item({ id: "B", dueDay: 21 })],
      }),
    );
    expect(dates(result)).toEqual(["2026-01-20"]);
    expect(result.days.at(-1)?.date).toBe("2026-01-20");
  });

  it("restricts to firstMonth/lastMonth inclusive", () => {
    const result = buildSchedule(
      input({
        horizonDays: 200,
        items: [item({ id: "Rent", dueDay: 1, firstMonth: "2026-03", lastMonth: "2026-05" })],
      }),
    );
    expect(dates(result)).toEqual(["2026-03-01", "2026-04-01", "2026-05-01"]);
  });

  it("schedules an item that has only nextDue", () => {
    const result = buildSchedule(
      input({
        items: [item({ id: "Once", nextDue: { date: "2026-01-20", amountCents: 70_00 } })],
      }),
    );
    expect(result.events.map((e) => [e.date, e.cents])).toEqual([["2026-01-20", -70_00]]);
  });
});

describe("buildSchedule: nextDue", () => {
  const nextDueItem = (date: string): ScheduleItem =>
    item({
      id: "Bill",
      dueDay: 15,
      nextDue: { date, amountCents: 150_00 },
    });

  it("overrides the amount, suppresses same-month and earlier dates, then resumes", () => {
    const result = buildSchedule(
      input({ horizonDays: 100, items: [nextDueItem("2026-02-20")] }),
    );
    expect(result.events.map((e) => [e.date, e.cents])).toEqual([
      ["2026-02-20", -150_00],
      ["2026-03-15", -100_00],
      ["2026-04-15", -100_00],
    ]);
  });

  it("ignores a stale nextDue (on or before asOf)", () => {
    for (const stale of ["2026-01-05", "2026-01-10"]) {
      const result = buildSchedule(input({ horizonDays: 40, items: [nextDueItem(stale)] }));
      expect(result.events.map((e) => [e.date, e.cents])).toEqual([
        ["2026-01-15", -100_00],
        ["2026-02-15", -100_00],
      ]);
    }
  });

  it("keeps earlier recurring dates suppressed when nextDue is beyond the horizon", () => {
    const result = buildSchedule(input({ horizonDays: 40, items: [nextDueItem("2026-06-01")] }));
    expect(result.events).toEqual([]);
  });
});

describe("buildSchedule: debts", () => {
  it("caps payments by remaining and stops at zero", () => {
    const result = buildSchedule(
      input({
        horizonDays: 130,
        items: [
          item({ id: "Loan", kind: "debt", dueDay: 1, amountCents: 300_00, remainingCents: 700_00 }),
        ],
      }),
    );
    expect(result.events.map((e) => [e.date, e.cents])).toEqual([
      ["2026-02-01", -300_00],
      ["2026-03-01", -300_00],
      ["2026-04-01", -100_00],
    ]);
  });

  it("pays the base amount indefinitely when remaining is unknown", () => {
    const result = buildSchedule(
      input({
        horizonDays: 70,
        items: [item({ id: "Loan", kind: "debt", dueDay: 1, amountCents: 300_00 })],
      }),
    );
    expect(result.events.map((e) => e.cents)).toEqual([-300_00, -300_00]);
  });

  it("pays a payInFull balance, then switches to estimated amounts", () => {
    const result = buildSchedule(
      input({
        horizonDays: 100,
        items: [
          item({
            id: "Card A",
            kind: "debt",
            payInFull: true,
            dueDay: 1,
            amountCents: 200_00,
            remainingCents: 450_00,
          }),
        ],
      }),
    );
    expect(result.events.map((e) => [e.date, e.cents, e.estimated])).toEqual([
      ["2026-02-01", -450_00, false],
      ["2026-03-01", -200_00, true],
      ["2026-04-01", -200_00, true],
    ]);
  });

  it("lets a nextDue partial payment come first on a payInFull card", () => {
    const result = buildSchedule(
      input({
        horizonDays: 70,
        items: [
          item({
            id: "Card A",
            kind: "debt",
            payInFull: true,
            dueDay: 20,
            amountCents: 200_00,
            remainingCents: 450_00,
            nextDue: { date: "2026-01-25", amountCents: 150_00 },
          }),
        ],
      }),
    );
    expect(result.events.map((e) => [e.date, e.cents, e.estimated])).toEqual([
      ["2026-01-25", -150_00, false],
      ["2026-02-20", -300_00, false],
      ["2026-03-20", -200_00, true],
    ]);
  });

  it("emits nothing when payInFull has no balance and no typical amount", () => {
    const result = buildSchedule(
      input({
        horizonDays: 70,
        items: [
          item({
            id: "Card A",
            kind: "debt",
            payInFull: true,
            dueDay: 1,
            amountCents: 0,
            remainingCents: 0,
          }),
        ],
      }),
    );
    expect(result.events).toEqual([]);
  });
});

describe("buildSchedule: events and balances", () => {
  it("orders incomes first within a day, then by label", () => {
    const result = buildSchedule(
      input({
        horizonDays: 10,
        items: [
          item({ id: "b", label: "Beta", dueDay: 15, amountCents: 30_00 }),
          item({ id: "a", label: "Alpha", dueDay: 15, amountCents: 100_00 }),
          item({ id: "z", label: "Zed", kind: "income", dueDay: 15, amountCents: 50_00 }),
        ],
      }),
    );
    expect(result.events.map((e) => e.label)).toEqual(["Zed", "Alpha", "Beta"]);
    expect(result.events.map((e) => e.balanceAfterCents)).toEqual([1_050_00, 950_00, 920_00]);
    expect(result.events.map((e) => e.key)).toEqual([
      "z:2026-01-15",
      "a:2026-01-15",
      "b:2026-01-15",
    ]);
  });

  it("starts the running balance at the sum of all accounts", () => {
    const result = buildSchedule(
      input({
        horizonDays: 10,
        accounts: [account(), account({ id: "sav", name: "Savings", balanceCents: 500_00 })],
        items: [item({ id: "Rent", dueDay: 15, amountCents: 200_00 })],
      }),
    );
    expect(result.events[0]?.balanceAfterCents).toBe(1_300_00);
  });

  it("marks events before today as past and folds them into today's balances", () => {
    const result = buildSchedule(
      input({
        horizonDays: 10,
        accounts: [account({ asOf: "2026-01-01" })],
        items: [
          item({ id: "Rent", dueDay: 5 }),
          item({ id: "Pay", kind: "income", dueDay: 15, amountCents: 500_00 }),
        ],
      }),
    );
    expect(result.events.map((e) => [e.date, e.past, e.balanceAfterCents])).toEqual([
      ["2026-01-05", true, 900_00],
      ["2026-01-15", false, 1_400_00],
    ]);
    expect(result.todayBalanceCents).toBe(900_00);
    expect(result.accountsToday).toEqual([{ accountId: "chk", balanceCents: 900_00 }]);
    expect(result.days).toHaveLength(11);
    expect(result.days[0]?.balanceCents).toBe(900_00);
    expect(result.days[0]?.outCents).toBe(0);
  });

  it("does not treat an event dated today as past", () => {
    const result = buildSchedule(
      input({
        horizonDays: 3,
        accounts: [account({ asOf: "2026-01-05" })],
        items: [item({ id: "Rent", dueDay: 10, amountCents: 200_00 })],
      }),
    );
    expect(result.events[0]?.past).toBe(false);
    expect(result.todayBalanceCents).toBe(1_000_00);
    expect(result.days[0]).toEqual({
      date: "2026-01-10",
      inCents: 0,
      outCents: 200_00,
      balanceCents: 800_00,
    });
  });

  it("splits past events across accounts", () => {
    const result = buildSchedule(
      input({
        horizonDays: 5,
        accounts: [
          account({ asOf: "2026-01-01" }),
          account({ id: "sav", name: "Savings", balanceCents: 500_00, asOf: "2026-01-01" }),
        ],
        items: [item({ id: "Fee", accountId: "sav", dueDay: 3, amountCents: 50_00 })],
      }),
    );
    expect(result.accountsToday).toEqual([
      { accountId: "chk", balanceCents: 1_000_00 },
      { accountId: "sav", balanceCents: 450_00 },
    ]);
    expect(result.todayBalanceCents).toBe(1_450_00);
  });
});

describe("buildSchedule: days and extremes", () => {
  const dayItems = [
    item({ id: "Pay", kind: "income", dueDay: 12, amountCents: 500_00 }),
    item({ id: "Rent", dueDay: 12, amountCents: 200_00 }),
    item({ id: "Phone", dueDay: 14, amountCents: 100_00 }),
  ];

  it("emits one day per date with sums and carried-forward balance", () => {
    const result = buildSchedule(input({ horizonDays: 5, items: dayItems }));
    expect(result.days).toEqual([
      { date: "2026-01-10", inCents: 0, outCents: 0, balanceCents: 1_000_00 },
      { date: "2026-01-11", inCents: 0, outCents: 0, balanceCents: 1_000_00 },
      { date: "2026-01-12", inCents: 500_00, outCents: 200_00, balanceCents: 1_300_00 },
      { date: "2026-01-13", inCents: 0, outCents: 0, balanceCents: 1_300_00 },
      { date: "2026-01-14", inCents: 0, outCents: 100_00, balanceCents: 1_200_00 },
      { date: "2026-01-15", inCents: 0, outCents: 0, balanceCents: 1_200_00 },
    ]);
  });

  it("picks the earliest day on a lowPoint tie and reports no negative day", () => {
    const result = buildSchedule(
      input({
        horizonDays: 5,
        items: [
          item({ id: "A", dueDay: 12, amountCents: 500_00 }),
          item({ id: "Pay", kind: "income", dueDay: 13, amountCents: 500_00 }),
          item({ id: "B", dueDay: 14, amountCents: 500_00 }),
        ],
      }),
    );
    expect(result.lowPoint).toEqual({ date: "2026-01-12", balanceCents: 500_00 });
    expect(result.firstNegativeDate).toBeNull();
  });

  it("reports the first negative day", () => {
    const result = buildSchedule(
      input({
        horizonDays: 5,
        accounts: [account({ balanceCents: 100_00 })],
        items: [
          item({ id: "Rent", dueDay: 12, amountCents: 300_00 }),
          item({ id: "Pay", kind: "income", dueDay: 13, amountCents: 500_00 }),
        ],
      }),
    );
    expect(result.firstNegativeDate).toBe("2026-01-12");
    expect(result.lowPoint).toEqual({ date: "2026-01-12", balanceCents: -200_00 });
  });

  it("falls back to today for lowPoint when nothing happens", () => {
    const result = buildSchedule(input({ horizonDays: 3 }));
    expect(result.lowPoint).toEqual({ date: "2026-01-10", balanceCents: 1_000_00 });
  });
});

describe("buildSchedule: unscheduled", () => {
  it("flags an undated monthly payment after its one-off override has passed", () => {
    const result = buildSchedule(
      input({
        items: [
          item({ id: "Bill", nextDue: { date: "2026-01-10", amountCents: 150_00 } }),
          item({ id: "Once", amountCents: 0, nextDue: { date: "2026-01-09", amountCents: 20_00 } }),
        ],
      }),
    );
    expect(result.events).toEqual([]);
    expect(result.unscheduled).toEqual([
      { itemId: "Bill", label: "Bill", kind: "expense", amountCents: 100_00, reason: "no-date" },
    ]);
  });

  it("surfaces a pay-in-full balance even without a typical monthly estimate", () => {
    const result = buildSchedule(
      input({
        items: [
          item({ id: "Card", kind: "debt", amountCents: 0, payInFull: true, remainingCents: 75_00 }),
        ],
      }),
    );
    expect(result.unscheduled).toEqual([
      { itemId: "Card", label: "Card", kind: "debt", amountCents: 75_00, reason: "no-date" },
    ]);
  });

  it("lists unschedulable items in input order with the right reason", () => {
    const result = buildSchedule(
      input({
        items: [
          item({ id: "NoAcct", accountId: null, dueDay: 5 }),
          item({ id: "Ghost", accountId: "missing", dueDay: 5 }),
          item({ id: "NoDate" }),
          item({ id: "Neither", accountId: null }),
          item({ id: "Zero", amountCents: 0 }),
          item({ id: "Ok", dueDay: 15 }),
        ],
      }),
    );
    expect(result.unscheduled.map((u) => [u.itemId, u.reason])).toEqual([
      ["NoAcct", "no-account"],
      ["Ghost", "no-account"],
      ["NoDate", "no-date"],
      ["Neither", "no-account"],
    ]);
    expect(result.unscheduled[0]).toEqual({
      itemId: "NoAcct",
      label: "NoAcct",
      kind: "expense",
      amountCents: 100_00,
      reason: "no-account",
    });
    expect(dates(result)).toEqual(["2026-01-15"]);
  });
});

describe("buildSchedule: transfers", () => {
  const two = (over: Partial<ScheduleInput>): ScheduleInput =>
    input({
      today: "2026-03-01",
      horizonDays: 20,
      accounts: [
        account({ id: "pay", name: "Checking", balanceCents: 1_000_00, asOf: "2026-03-01" }),
        account({ id: "bills", name: "Bills", balanceCents: 0, asOf: "2026-03-01" }),
      ],
      fundingAccountId: "pay",
      ...over,
    });

  it("gives no advice without a usable funding account", () => {
    const items = [item({ id: "Rent", accountId: "bills", dueDay: 5, amountCents: 500_00 })];
    expect(buildSchedule(two({ items, fundingAccountId: null })).transfers).toEqual([]);
    expect(buildSchedule(two({ items, fundingAccountId: "ghost" })).transfers).toEqual([]);
    expect(
      buildSchedule(
        input({ items: [item({ id: "Rent", dueDay: 15 })], fundingAccountId: "chk" }),
      ).transfers,
    ).toEqual([]);
  });

  it("gives no advice when nothing runs short", () => {
    const items = [item({ id: "Rent", accountId: "bills", dueDay: 5, amountCents: 500_00 })];
    const result = buildSchedule(
      two({
        accounts: [
          account({ id: "pay", balanceCents: 1_000_00, asOf: "2026-03-01" }),
          account({ id: "bills", balanceCents: 600_00, asOf: "2026-03-01" }),
        ],
        items,
      }),
    );
    expect(result.transfers).toEqual([]);
  });

  it("matches the worked example with a partial transfer carried into a tight one", () => {
    const result = buildSchedule({
      today: "2026-12-05",
      horizonDays: 30,
      accounts: [
        account({ id: "pay", name: "Checking", balanceCents: 100_00, asOf: "2026-12-04" }),
        account({ id: "bills", name: "Bills", balanceCents: 3_000_00, asOf: "2026-12-04" }),
      ],
      fundingAccountId: "pay",
      items: [
        item({ id: "Pay", label: "Paycheck", kind: "income", accountId: "pay", dueDay: 7, amountCents: 5_000_00 }),
        item({ id: "Loan", label: "Loan", accountId: "bills", dueDay: 6, amountCents: 300_00 }),
        item({ id: "Rent", label: "Rent", accountId: "bills", dueDay: 7, amountCents: 5_000_00 }),
        item({ id: "Phone", label: "Phone", accountId: "pay", dueDay: 8, amountCents: 200_00 }),
      ],
    });
    expect(result.transfers).toEqual([
      {
        date: "2026-12-05",
        fromAccountId: "pay",
        toAccountId: "bills",
        cents: 100_00,
        shortCents: 2_200_00,
        firstShortDate: "2026-12-07",
        firstShortLabel: "Rent",
        overdrawn: false,
        coversThrough: "2026-12-07",
        tight: false,
      },
      {
        date: "2026-12-07",
        fromAccountId: "pay",
        toAccountId: "bills",
        cents: 2_200_00,
        shortCents: 0,
        firstShortDate: "2026-12-07",
        firstShortLabel: "Rent",
        overdrawn: false,
        coversThrough: "2027-01-04",
        tight: true,
      },
    ]);
  });

  it("serves receiving accounts by earliest shortfall when the funding account is short", () => {
    const result = buildSchedule(
      input({
        today: "2026-03-01",
        horizonDays: 20,
        fundingAccountId: "pay",
        accounts: [
          account({ id: "pay", balanceCents: 500_00, asOf: "2026-03-01" }),
          account({ id: "b1", name: "Bills 1", balanceCents: 0, asOf: "2026-03-01" }),
          account({ id: "b2", name: "Bills 2", balanceCents: 0, asOf: "2026-03-01" }),
        ],
        items: [
          item({ id: "Late", accountId: "b1", dueDay: 10, amountCents: 400_00 }),
          item({ id: "Early", accountId: "b2", dueDay: 5, amountCents: 300_00 }),
        ],
      }),
    );
    expect(result.transfers).toEqual([
      {
        date: "2026-03-01",
        fromAccountId: "pay",
        toAccountId: "b2",
        cents: 300_00,
        shortCents: 0,
        firstShortDate: "2026-03-05",
        firstShortLabel: "Early",
        overdrawn: false,
        coversThrough: "2026-03-21",
        tight: false,
      },
      {
        date: "2026-03-01",
        fromAccountId: "pay",
        toAccountId: "b1",
        cents: 200_00,
        shortCents: 200_00,
        firstShortDate: "2026-03-10",
        firstShortLabel: "Late",
        overdrawn: false,
        coversThrough: "2026-03-21",
        tight: false,
      },
    ]);
  });

  it("reserves the funding account's own upcoming bills before transferring", () => {
    const result = buildSchedule(
      two({
        items: [
          item({ id: "Car", accountId: "pay", dueDay: 3, amountCents: 800_00 }),
          item({ id: "Rent", accountId: "bills", dueDay: 5, amountCents: 500_00 }),
        ],
      }),
    );
    expect(result.transfers).toHaveLength(1);
    expect(result.transfers[0]).toMatchObject({
      cents: 200_00,
      shortCents: 300_00,
      firstShortLabel: "Rent",
      overdrawn: false,
    });
  });
});

describe("buildSchedule: payInFull statements", () => {
  const card = (over: Partial<ScheduleItem>): ScheduleItem =>
    item({ id: "Card A", kind: "debt", payInFull: true, ...over });
  const rows = (items: ScheduleItem[]): [string, number, boolean][] =>
    buildSchedule(input({ horizonDays: 70, items })).events.map((e) => [e.date, e.cents, e.estimated]);

  it("pays the nextDue statement exactly when the stored balance is lower or missing", () => {
    const statement = { date: "2026-01-20", amountCents: 2_500_00 };
    const expected = [
      ["2026-01-20", -2_500_00, false],
      ["2026-02-09", -1_800_00, true],
      ["2026-03-09", -1_800_00, true],
    ];
    for (const remainingCents of [500_00, 0, null]) {
      expect(
        rows([card({ dueDay: 9, amountCents: 1_800_00, remainingCents, nextDue: statement })]),
      ).toEqual(expected);
    }
  });

  it("pays the larger of the leftover balance and the typical amount in the cycle after a statement", () => {
    const smallLeftover = card({
      dueDay: 11,
      amountCents: 200_00,
      remainingCents: 260_00,
      nextDue: { date: "2026-01-11", amountCents: 190_00 },
    });
    expect(rows([smallLeftover])).toEqual([
      ["2026-01-11", -190_00, false],
      ["2026-02-11", -200_00, true],
      ["2026-03-11", -200_00, true],
    ]);

    const largeLeftover = card({
      dueDay: 12,
      amountCents: 150_00,
      remainingCents: 480_00,
      nextDue: { date: "2026-01-12", amountCents: 120_00 },
    });
    expect(rows([largeLeftover])).toEqual([
      ["2026-01-12", -120_00, false],
      ["2026-02-12", -360_00, false],
      ["2026-03-12", -150_00, true],
    ]);
  });
});

describe("buildSchedule: data slips", () => {
  it("treats a balance dated after today as read today", () => {
    const result = buildSchedule(
      input({
        accounts: [account({ asOf: "2026-01-12" })],
        items: [item({ id: "Rent", dueDay: 11 })],
      }),
    );
    expect(dates(result)).toEqual(["2026-01-11"]);
  });

  it("reports an unschedulable item by its nextDue amount when it has no usual amount", () => {
    const result = buildSchedule(
      input({
        items: [
          item({
            id: "Card A",
            accountId: null,
            amountCents: 0,
            nextDue: { date: "2026-01-20", amountCents: 50_00 },
          }),
        ],
      }),
    );
    expect(result.unscheduled).toEqual([
      { itemId: "Card A", label: "Card A", kind: "expense", amountCents: 50_00, reason: "no-account" },
    ]);
  });
});

describe("buildSchedule: overdrawn receiving account", () => {
  const overdrawn = (items: ScheduleItem[]): ScheduleInput =>
    input({
      today: "2026-03-01",
      horizonDays: 20,
      accounts: [
        account({ id: "pay", name: "Checking", balanceCents: 1_000_00, asOf: "2026-03-01" }),
        account({ id: "bills", name: "Bills", balanceCents: -100_00, asOf: "2026-03-01" }),
      ],
      fundingAccountId: "pay",
      items,
    });
  const advice = {
    date: "2026-03-01",
    fromAccountId: "pay",
    toAccountId: "bills",
    cents: 100_00,
    shortCents: 0,
    firstShortDate: "2026-03-01",
    firstShortLabel: "Bills",
    overdrawn: true,
    coversThrough: "2026-03-21",
    tight: true,
  };

  it("advises covering the deficit today even when nothing is due", () => {
    expect(buildSchedule(overdrawn([])).transfers).toEqual([advice]);
  });

  it("does not let a later deposit shrink or relabel the deficit", () => {
    const refund = item({ id: "Refund", kind: "income", accountId: "bills", dueDay: 5, amountCents: 30_00 });
    expect(buildSchedule(overdrawn([refund])).transfers).toEqual([advice]);
  });

  it("adds the window's bills on top of the deficit", () => {
    const rent = item({ id: "Rent", accountId: "bills", dueDay: 5, amountCents: 500_00 });
    expect(buildSchedule(overdrawn([rent])).transfers).toEqual([{ ...advice, cents: 600_00 }]);
  });
});
