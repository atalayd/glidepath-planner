import { describe, expect, it } from "vitest";
import {
  quickFacts,
  runningBalance,
  splitByVerdict,
  spendingPace,
  totalsBy,
} from "@/lib/checkin";
import type { CheckinTxn } from "@/lib/schemas";

const txn = (over: Partial<CheckinTxn>): CheckinTxn => ({
  date: "2026-10-01",
  merchant: "Shop",
  amountCents: 10_00,
  account: "Card",
  category: "Shopping",
  verdict: "need",
  reason: "Everything else",
  pending: false,
  ...over,
});

describe("splitByVerdict", () => {
  it("counts a capped reason as needed up to the cap and the overflow as could-cut", () => {
    const txns = [
      txn({ reason: "Shopping", amountCents: 600_00 }),
      txn({ reason: "Shopping", amountCents: 300_00 }),
      txn({ verdict: "oneoff", reason: "Party", amountCents: 250_00 }),
      txn({ verdict: "cut", reason: "Coffee", amountCents: 40_00 }),
    ];
    const split = splitByVerdict(txns, [{ reason: "Shopping", capCents: 800_00 }]);

    expect(split.need.cents).toBe(800_00);
    expect(split.oneoff.cents).toBe(250_00);
    expect(split.cut.cents).toBe(140_00);
    expect(split.cut.reasons).toEqual([
      { reason: "Shopping", cents: 100_00, spentCents: 900_00, capCents: 800_00, count: 2 },
      { reason: "Coffee", cents: 40_00, spentCents: 40_00, capCents: null, count: 1 },
    ]);
    expect(split.need.cents + split.oneoff.cents + split.cut.cents).toBe(1190_00);
  });

  it("leaves a capped reason fully needed while under the cap", () => {
    const split = splitByVerdict([txn({ reason: "Dining", amountCents: 90_00 })], [
      { reason: "Dining", capCents: 150_00 },
    ]);
    expect(split.need.cents).toBe(90_00);
    expect(split.cut.reasons).toEqual([]);
  });

  it("nets refunds inside their reason", () => {
    const split = splitByVerdict(
      [
        txn({ verdict: "oneoff", reason: "Concert", amountCents: 80_00 }),
        txn({ verdict: "oneoff", reason: "Concert", amountCents: -20_00 }),
      ],
      [],
    );
    expect(split.oneoff.cents).toBe(60_00);
  });
});

describe("totalsBy", () => {
  it("sums and counts per key, biggest first", () => {
    const totals = totalsBy(
      [
        txn({ category: "Groceries", amountCents: 50_00 }),
        txn({ category: "Dining", amountCents: 70_00 }),
        txn({ category: "Groceries", amountCents: 30_00 }),
      ],
      (t) => t.category,
    );
    expect(totals).toEqual([
      { key: "Groceries", cents: 80_00, count: 2 },
      { key: "Dining", cents: 70_00, count: 1 },
    ]);
  });
});

describe("spendingPace", () => {
  it("accumulates by day across the whole month against straight-line budgets", () => {
    const pace = spendingPace(
      [
        txn({ date: "2026-10-01", amountCents: 100_00 }),
        txn({ date: "2026-10-01", amountCents: 20_00 }),
        txn({ date: "2026-10-03", amountCents: 30_00 }),
        txn({ date: "2026-09-30", amountCents: 999_00 }),
      ],
      "2026-10",
      3100_00,
      6200_00,
    );
    expect(pace).toHaveLength(31);
    expect(pace[0]).toEqual({
      day: 1,
      dayCents: 120_00,
      cumulativeCents: 120_00,
      planCents: 100_00,
      realisticCents: 200_00,
    });
    expect(pace[2]?.cumulativeCents).toBe(150_00);
    expect(pace[30]).toMatchObject({ cumulativeCents: 150_00, planCents: 3100_00 });
  });

  it("knows February's length", () => {
    expect(spendingPace([], "2027-02", 0, 0)).toHaveLength(28);
  });
});

describe("runningBalance", () => {
  it("groups same-day events and finds the lowest end-of-day balance", () => {
    const result = runningBalance(1000_00, [
      { day: 5, label: "Paycheck", cents: 3000_00 },
      { day: 1, label: "Mortgage", cents: -900_00 },
      { day: 1, label: "Water", cents: -50_00 },
      { day: 7, label: "Card", cents: -500_00 },
    ]);
    expect(result.points.map((p) => [p.day, p.balanceCents])).toEqual([
      [0, 1000_00],
      [1, 50_00],
      [5, 3050_00],
      [7, 2550_00],
    ]);
    expect(result.points[1]?.events).toHaveLength(2);
    expect(result.low).toMatchObject({ day: 1, balanceCents: 50_00 });
    expect(result.endCents).toBe(2550_00);
  });

  it("reports today as the low point when nothing goes out", () => {
    const result = runningBalance(500_00, [{ day: 5, label: "Paycheck", cents: 100_00 }]);
    expect(result.low.day).toBe(0);
  });
});

describe("quickFacts", () => {
  it("counts small purchases and leaves refunds out of counts but not the total", () => {
    const facts = quickFacts(
      [
        txn({ amountCents: 4_50 }),
        txn({ amountCents: 14_99 }),
        txn({ amountCents: 15_00 }),
        txn({ amountCents: -5_00 }),
      ],
      15_00,
    );
    expect(facts).toEqual({ count: 3, totalCents: 29_49, smallCount: 2, smallCents: 19_49 });
  });
});
