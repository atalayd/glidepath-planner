import { describe, expect, it } from "vitest";
import type { CardInput, PlanInput } from "./types";
import { HORIZON_MONTHS, simulate } from "./simulate";

const card = (over: Partial<CardInput> & { id: string }): CardInput => ({
  name: over.id,
  owner: "Alex",
  limitCents: 1_000_000,
  balanceCents: 0,
  promoEndMonth: null,
  plannedPaymentCents: 0,
  ...over,
});

const plan = (over: Partial<PlanInput>): PlanInput => ({
  startMonth: "2026-07",
  incomeCents: 10_000_00,
  expenseCents: 5_000_00,
  cards: [],
  strategy: "deadline-first",
  ...over,
});

const cardSummary = (result: ReturnType<typeof simulate>, id: string) => {
  const summary = result.cards.find((c) => c.cardId === id);
  if (!summary) throw new Error(`no summary for card ${id}`);
  return summary;
};

const monthCard = (
  result: ReturnType<typeof simulate>,
  monthIndex: number,
  id: string,
) => {
  const snapshot = result.months[monthIndex];
  if (!snapshot) throw new Error(`no month at index ${monthIndex}`);
  const state = snapshot.cards.find((c) => c.cardId === id);
  if (!state) throw new Error(`no card ${id} in month ${snapshot.month}`);
  return state;
};

describe("simulate: basic payoff", () => {
  it("pays a single card down to zero on schedule", () => {
    const result = simulate(
      plan({ cards: [card({ id: "a", balanceCents: 900_00, plannedPaymentCents: 300_00 })] }),
    );
    expect(result.months).toHaveLength(3);
    expect(result.debtFreeMonth).toBe("2026-09");
    expect(cardSummary(result, "a").payoffMonth).toBe("2026-09");
    expect(monthCard(result, 0, "a").balanceCents).toBe(600_00);
    expect(monthCard(result, 2, "a").balanceCents).toBe(0);
  });

  it("reports net cash flow as income minus expenses minus actual payments", () => {
    const result = simulate(
      plan({ cards: [card({ id: "a", balanceCents: 900_00, plannedPaymentCents: 300_00 })] }),
    );
    expect(result.months[0]?.netCashFlowCents).toBe(10_000_00 - 5_000_00 - 300_00);
  });

  it("handles a plan with no cards", () => {
    const result = simulate(plan({}));
    expect(result.debtFreeMonth).toBe("2026-07");
    expect(result.months).toHaveLength(1);
    expect(result.alerts).toEqual([]);
  });

  it("finishes immediately when payment exceeds balance in month one", () => {
    const result = simulate(
      plan({
        cards: [
          card({ id: "a", balanceCents: 200_00, plannedPaymentCents: 500_00 }),
          card({ id: "b", balanceCents: 300_00 }),
        ],
      }),
    );
    expect(result.debtFreeMonth).toBe("2026-07");
    expect(result.months).toHaveLength(1);
    expect(result.months[0]?.paymentsCents).toBe(500_00);
    expect(cardSummary(result, "a").payoffMonth).toBe("2026-07");
    expect(cardSummary(result, "b").payoffMonth).toBe("2026-07");
  });
});

describe("simulate: freed-cash waterfall", () => {
  it("cascades the final partial payment's remainder in the same month", () => {
    const result = simulate(
      plan({
        cards: [
          card({ id: "a", balanceCents: 700_00, plannedPaymentCents: 300_00 }),
          card({ id: "b", balanceCents: 500_00 }),
        ],
      }),
    );
    // month 3 (2026-09): a pays its last 100, the 200 remainder flows to b
    expect(cardSummary(result, "a").payoffMonth).toBe("2026-09");
    expect(monthCard(result, 2, "b").balanceCents).toBe(300_00);
    // month 4: a's full 300 planned payment is freed and flows to b
    expect(cardSummary(result, "b").payoffMonth).toBe("2026-10");
    expect(result.months[3]?.recurringFreedCents).toBe(300_00);
  });

  it("chains multiple payoffs within a single month", () => {
    const result = simulate(
      plan({
        cards: [
          card({ id: "a", balanceCents: 200_00, plannedPaymentCents: 500_00 }),
          card({ id: "b", balanceCents: 250_00 }),
          card({ id: "c", balanceCents: 100_00 }),
        ],
      }),
    );
    expect(monthCard(result, 0, "a").balanceCents).toBe(0);
    expect(monthCard(result, 0, "b").balanceCents).toBe(0);
    expect(monthCard(result, 0, "c").balanceCents).toBe(50_00);
  });

  it("rollover accelerates the second card's payoff", () => {
    const result = simulate(
      plan({
        cards: [
          card({ id: "a", balanceCents: 600_00, plannedPaymentCents: 300_00 }),
          card({ id: "b", balanceCents: 900_00, plannedPaymentCents: 100_00 }),
        ],
      }),
    );
    // Without rollover b would take 9 months; a's freed 300/mo from month 3 finishes it in month 4.
    expect(cardSummary(result, "a").payoffMonth).toBe("2026-08");
    expect(cardSummary(result, "b").payoffMonth).toBe("2026-10");
  });

  it("counts a card that starts at zero balance as freed capacity from month one", () => {
    const result = simulate(
      plan({
        cards: [
          card({ id: "z", balanceCents: 0, plannedPaymentCents: 400_00 }),
          card({ id: "b", balanceCents: 1_000_00, plannedPaymentCents: 100_00 }),
        ],
      }),
    );
    expect(monthCard(result, 0, "b").balanceCents).toBe(500_00);
    expect(result.months[0]?.recurringFreedCents).toBe(400_00);
    expect(cardSummary(result, "z").payoffMonth).toBe("2026-07");
    expect(cardSummary(result, "b").payoffMonth).toBe("2026-08");
  });

  it("commits extraMonthlyCents to the pool from month one", () => {
    const result = simulate(
      plan({
        cards: [card({ id: "b", balanceCents: 1_000_00, plannedPaymentCents: 100_00 })],
        extraMonthlyCents: 150_00,
      }),
    );
    expect(monthCard(result, 0, "b").balanceCents).toBe(750_00);
  });

  it("conserves money: total payments equal total starting balances", () => {
    const result = simulate(
      plan({
        cards: [
          card({ id: "a", balanceCents: 700_00, plannedPaymentCents: 300_00 }),
          card({ id: "b", balanceCents: 543_21, plannedPaymentCents: 87_65 }),
          card({ id: "c", balanceCents: 1_234_56 }),
        ],
      }),
    );
    expect(result.debtFreeMonth).not.toBeNull();
    const totalPaid = result.months.reduce((sum, m) => sum + m.paymentsCents, 0);
    expect(totalPaid).toBe(700_00 + 543_21 + 1_234_56);
  });

  it("keeps total balance non-increasing", () => {
    const result = simulate(
      plan({
        cards: [
          card({ id: "a", balanceCents: 700_00, plannedPaymentCents: 300_00 }),
          card({ id: "b", balanceCents: 543_21, plannedPaymentCents: 87_65 }),
        ],
      }),
    );
    let previous = Number.MAX_SAFE_INTEGER;
    for (const m of result.months) {
      expect(m.totalBalanceCents).toBeLessThanOrEqual(previous);
      previous = m.totalBalanceCents;
    }
  });
});

describe("simulate: allocation strategies", () => {
  const strategyCards = () => [
    card({ id: "z", balanceCents: 0, plannedPaymentCents: 200_00 }),
    card({ id: "x", balanceCents: 600_00, plannedPaymentCents: 50_00, promoEndMonth: "2026-12" }),
    card({ id: "y", balanceCents: 600_00, plannedPaymentCents: 50_00, promoEndMonth: "2027-06" }),
  ];

  it("deadline-first sends freed cash to the soonest-expiring promo", () => {
    const result = simulate(plan({ cards: strategyCards() }));
    expect(monthCard(result, 0, "x").balanceCents).toBe(350_00);
    expect(monthCard(result, 0, "y").balanceCents).toBe(550_00);
  });

  it("manual strategy overrides deadline order", () => {
    const result = simulate(
      plan({ cards: strategyCards(), strategy: "manual", manualPriority: ["y", "x"] }),
    );
    expect(monthCard(result, 0, "y").balanceCents).toBe(350_00);
    expect(monthCard(result, 0, "x").balanceCents).toBe(550_00);
  });

  it("sends freed cash to no-promo cards only after promo cards, biggest balance first", () => {
    const result = simulate(
      plan({
        cards: [
          card({ id: "z", balanceCents: 0, plannedPaymentCents: 100_00 }),
          card({ id: "p", balanceCents: 150_00, plannedPaymentCents: 50_00, promoEndMonth: "2027-06" }),
          card({ id: "n1", balanceCents: 400_00, plannedPaymentCents: 10_00 }),
          card({ id: "n2", balanceCents: 900_00, plannedPaymentCents: 10_00 }),
        ],
      }),
    );
    // month 1: pool 100 → p (promo) first: 150 − 50 − 100 = 0; no remainder
    expect(monthCard(result, 0, "p").balanceCents).toBe(0);
    // month 2: pool = z 100 + p 50 → n2 (bigger balance): 900 − 10 − 10 − 150 = 730
    expect(monthCard(result, 1, "n2").balanceCents).toBe(730_00);
    expect(monthCard(result, 1, "n1").balanceCents).toBe(380_00);
  });
});

describe("simulate: promo outcomes and alerts", () => {
  it("treats payoff in the promo's final month as on time", () => {
    const result = simulate(
      plan({
        cards: [
          card({ id: "a", balanceCents: 600_00, plannedPaymentCents: 200_00, promoEndMonth: "2026-09" }),
        ],
      }),
    );
    const summary = cardSummary(result, "a");
    expect(summary.payoffMonth).toBe("2026-09");
    expect(summary.paidBeforePromoEnd).toBe(true);
    expect(summary.residualAtPromoEndCents).toBe(0);
    expect(result.alerts).toEqual([]);
  });

  it("raises promo-miss with the residual balance and the payment that would fix it", () => {
    const result = simulate(
      plan({
        cards: [
          card({ id: "a", balanceCents: 600_00, plannedPaymentCents: 100_00, promoEndMonth: "2026-09" }),
        ],
      }),
    );
    const summary = cardSummary(result, "a");
    expect(summary.paidBeforePromoEnd).toBe(false);
    expect(summary.residualAtPromoEndCents).toBe(300_00);
    expect(result.alerts).toEqual([
      { type: "promo-miss", cardId: "a", residualCents: 300_00, requiredPaymentCents: 200_00 },
    ]);
  });

  it("reports a promo that expired before the start month", () => {
    const result = simulate(
      plan({
        cards: [
          card({ id: "a", balanceCents: 500_00, plannedPaymentCents: 100_00, promoEndMonth: "2026-06" }),
        ],
      }),
    );
    const summary = cardSummary(result, "a");
    expect(summary.paidBeforePromoEnd).toBe(false);
    expect(summary.residualAtPromoEndCents).toBe(500_00);
    expect(result.alerts).toEqual([
      { type: "promo-miss", cardId: "a", residualCents: 500_00, requiredPaymentCents: null },
    ]);
  });

  it("flags a card that never gets paid as unpayable, not promo-miss", () => {
    const result = simulate(
      plan({
        cards: [
          card({ id: "wf", balanceCents: 2_808_00, plannedPaymentCents: 0, promoEndMonth: "2027-06" }),
        ],
      }),
    );
    expect(result.debtFreeMonth).toBeNull();
    expect(result.months).toHaveLength(HORIZON_MONTHS);
    expect(cardSummary(result, "wf").payoffMonth).toBeNull();
    // 2808.00 over the 12 promo months (2026-07 … 2027-06) = 234.00/mo
    expect(result.alerts).toEqual([
      { type: "unpayable", cardId: "wf", requiredPaymentCents: 234_00 },
    ]);
  });

  it("does not flag a zero-balance card whose promo already expired", () => {
    // A store card the user paid off and kept in the app: no residual at
    // promo end means no deferred-interest exposure, so no alert.
    const result = simulate(
      plan({
        cards: [
          card({ id: "paidoff", balanceCents: 0, plannedPaymentCents: 0, promoEndMonth: "2026-06" }),
        ],
      }),
    );
    expect(result.alerts).toEqual([]);
    expect(cardSummary(result, "paidoff").paidBeforePromoEnd).toBe(true);
  });

  it("breaks same-deadline ties by smaller balance first", () => {
    // Clearing the smaller card first frees its planned payment sooner —
    // and keeps allocation deterministic on data, not on document ids.
    const result = simulate(
      plan({
        cards: [
          card({ id: "z", balanceCents: 0, plannedPaymentCents: 100_00 }),
          card({ id: "big", balanceCents: 900_00, plannedPaymentCents: 50_00, promoEndMonth: "2027-06" }),
          card({ id: "small", balanceCents: 300_00, plannedPaymentCents: 50_00, promoEndMonth: "2027-06" }),
        ],
      }),
    );
    expect(monthCard(result, 0, "small").balanceCents).toBe(150_00);
    expect(monthCard(result, 0, "big").balanceCents).toBe(850_00);
  });

  it("breaks allocation ties by codepoint order, not host locale", () => {
    // "I2" (0x49) sorts before "i1" (0x69) by codepoint; en-locale
    // localeCompare would say the opposite. Same promo deadline forces the
    // tie-break to decide who receives the freed pool.
    const result = simulate(
      plan({
        cards: [
          card({ id: "z", balanceCents: 0, plannedPaymentCents: 100_00 }),
          card({ id: "i1", balanceCents: 500_00, plannedPaymentCents: 50_00, promoEndMonth: "2026-12" }),
          card({ id: "I2", balanceCents: 500_00, plannedPaymentCents: 50_00, promoEndMonth: "2026-12" }),
        ],
      }),
    );
    expect(monthCard(result, 0, "I2").balanceCents).toBe(350_00);
    expect(monthCard(result, 0, "i1").balanceCents).toBe(450_00);
  });

  it("simulates past 120 months when a promo deadline requires it", () => {
    // 150.00 at 1.00/month clears in month 150 — beyond the default horizon
    // but before the 2039-06 promo end, so this is on time, not unpayable.
    const result = simulate(
      plan({
        cards: [
          card({ id: "slow", balanceCents: 150_00, plannedPaymentCents: 1_00, promoEndMonth: "2039-06" }),
        ],
      }),
    );
    const summary = cardSummary(result, "slow");
    expect(summary.payoffMonth).toBe("2038-12");
    expect(summary.paidBeforePromoEnd).toBe(true);
    expect(summary.residualAtPromoEndCents).toBe(0);
    expect(result.alerts).toEqual([]);
  });

  it("flags negative cash flow with the monthly shortfall", () => {
    const result = simulate(
      plan({
        incomeCents: 3_000_00,
        expenseCents: 2_500_00,
        cards: [card({ id: "a", balanceCents: 6_000_00, plannedPaymentCents: 600_00 })],
      }),
    );
    expect(result.alerts).toContainEqual({
      type: "negative-cash-flow",
      monthlyShortfallCents: 100_00,
      month: "2026-07",
    });
  });
});
