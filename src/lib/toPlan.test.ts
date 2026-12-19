import { describe, expect, it } from "vitest";
import { simulate } from "@/engine";
import type { Debt, Household } from "@/lib/schemas";
import { toPlan } from "@/lib/toPlan";

const household: Household = {
  id: "h1",
  name: "Test",
  memberUids: ["u1"],
  currency: "USD",
  strategy: "deadline-first",
  manualPriority: [],
  extraMonthlyCents: 0,
  createdAt: 0,
};

const loan = (over: Partial<Debt> & { id: string }): Debt => ({
  name: over.id,
  kind: "loan",
  owner: "Alex",
  balanceCents: 0,
  limitCents: 0,
  promoEndMonth: null,
  apr: null,
  deferredInterest: false,
  paymentCents: 300_00,
  paidFrom: null,
  dueDay: null,
  active: true,
  createdAt: 0,
  ...over,
});

const income = { id: "i", name: "Income", amountCents: 8_000_00, dueDay: null, createdAt: 0 };

it("waits for the first payment month before applying a card's budget", () => {
  const card = loan({
    id: "future", kind: "card", startMonth: "2026-09", balanceCents: 600_00,
  });
  const result = simulate(toPlan("2026-07", household, [card], [income], []));
  expect(result.months.map((m) => m.paymentsCents)).toEqual([0, 0, 300_00, 300_00]);
  expect(result.debtFreeMonth).toBe("2026-10");
});

describe("toPlan: loan payment windows", () => {
  it("keeps an undated loan as a constant expense", () => {
    const plan = toPlan("2026-07", household, [loan({ id: "auto" })], [income], []);
    expect(plan.expenseCents).toBe(300_00);
    expect(plan.events ?? []).toHaveLength(0);
  });

  it("starts a future-dated loan at its start month", () => {
    const plan = toPlan(
      "2026-07",
      household,
      [loan({ id: "roof", startMonth: "2026-10" })],
      [income],
      [],
    );
    expect(plan.expenseCents).toBe(0);
    expect(plan.events).toContainEqual(
      expect.objectContaining({ kind: "expense-change", startMonth: "2026-10", amountCents: 300_00 }),
    );
  });

  it("ends a loan the month after its end month", () => {
    const plan = toPlan(
      "2026-07",
      household,
      [loan({ id: "auto", endMonth: "2028-06" })],
      [income],
      [],
    );
    expect(plan.expenseCents).toBe(300_00);
    expect(plan.events).toContainEqual(
      expect.objectContaining({ kind: "expense-change", startMonth: "2028-07", amountCents: -300_00 }),
    );
    // and the simulation's monthly expense actually drops
    const result = simulate(plan);
    expect(result.months[0]?.expenseCents).toBe(300_00);
    const offset = 24; // 2028-07 is 24 months after 2026-07
    expect(result.months[offset]?.expenseCents ?? plan.expenseCents - 300_00).toBe(0);
  });

  it("excludes a loan that already ended", () => {
    const plan = toPlan(
      "2026-07",
      household,
      [loan({ id: "old", endMonth: "2026-06" })],
      [income],
      [],
    );
    expect(plan.expenseCents).toBe(0);
    expect(plan.events ?? []).toHaveLength(0);
  });

  it("treats a loan started in the past as active with only an end event", () => {
    const plan = toPlan(
      "2026-07",
      household,
      [loan({ id: "auto", startMonth: "2024-01", endMonth: "2029-12" })],
      [income],
      [],
    );
    expect(plan.expenseCents).toBe(300_00);
    expect(plan.events).toHaveLength(1);
    expect(plan.events?.[0]).toMatchObject({ kind: "expense-change", startMonth: "2030-01" });
  });
});
