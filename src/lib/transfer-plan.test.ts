import { describe, expect, it } from "vitest";
import type { TransferAdvice } from "@/engine";
import { planTransfers } from "@/lib/transfer-plan";

const transfer = (over: Partial<TransferAdvice> = {}): TransferAdvice => ({
  date: "2026-12-05",
  fromAccountId: "main",
  toAccountId: "bills",
  cents: 500_00,
  shortCents: 0,
  firstShortDate: "2026-12-12",
  firstShortLabel: "Rent",
  coversThrough: "2026-12-20",
  overdrawn: false,
  tight: false,
  ...over,
});

describe("planTransfers", () => {
  it("merges a short transfer with the payday transfer on the draft day", () => {
    const planned = planTransfers([
      transfer({ cents: 100_00, shortCents: 2_000_00, firstShortDate: "2026-12-07", firstShortLabel: "Mortgage" }),
      transfer({ date: "2026-12-07", cents: 3_000_00, coversThrough: "2026-12-21" }),
    ]);
    expect(planned).toEqual([
      {
        date: "2026-12-07",
        fromAccountId: "main",
        toAccountId: "bills",
        cents: 3_100_00,
        coversThrough: "2026-12-21",
        shortCents: 0,
        firstShortDate: "2026-12-07",
        firstShortLabel: "Mortgage",
        sameDayLabel: "Mortgage",
        overdrawn: false,
      },
    ]);
  });

  it("passes overdrawn through and drops the same-day bill label", () => {
    const [only] = planTransfers([
      transfer({ tight: true, overdrawn: true, firstShortDate: "2026-12-05", firstShortLabel: "Bills 2222" }),
    ]);
    expect(only).toMatchObject({ overdrawn: true, sameDayLabel: null });
  });

  it("takes overdrawn from the partner of a merged pair", () => {
    const [merged] = planTransfers([
      transfer({ cents: 100_00, shortCents: 400_00, firstShortDate: "2026-12-07", firstShortLabel: "Rent" }),
      transfer({ date: "2026-12-07", overdrawn: true, tight: true, firstShortDate: "2026-12-07" }),
    ]);
    expect(merged).toMatchObject({ overdrawn: true, sameDayLabel: null });
  });

  it("keeps a short transfer with no partner as is", () => {
    const [only] = planTransfers([transfer({ cents: 100_00, shortCents: 400_00 })]);
    expect(only).toMatchObject({ date: "2026-12-05", cents: 100_00, shortCents: 400_00, sameDayLabel: null });
  });

  it("labels a tight transfer with the same-day bill", () => {
    const [only] = planTransfers([transfer({ tight: true, firstShortDate: "2026-12-05", firstShortLabel: "Rent" })]);
    expect(only?.sameDayLabel).toBe("Rent");
  });

  it("gives a plain transfer no same-day label", () => {
    expect(planTransfers([transfer()])[0]?.sameDayLabel).toBeNull();
  });

  it("does not merge with a transfer to a different account", () => {
    const planned = planTransfers([
      transfer({ cents: 100_00, shortCents: 400_00, firstShortDate: "2026-12-07" }),
      transfer({ date: "2026-12-07", toAccountId: "other", cents: 400_00 }),
    ]);
    expect(planned).toHaveLength(2);
  });

  it("drops entries with nothing to move and nothing short", () => {
    expect(planTransfers([transfer({ cents: 0 })])).toEqual([]);
  });

  it("returns an empty plan for no transfers", () => {
    expect(planTransfers([])).toEqual([]);
  });
});
