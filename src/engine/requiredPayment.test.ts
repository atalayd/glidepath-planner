import { describe, expect, it } from "vitest";
import type { CardInput, PlanInput } from "./types";
import { requiredPaymentCents } from "./simulate";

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

describe("requiredPaymentCents", () => {
  it("divides evenly across the promo months when alone", () => {
    const p = plan({
      cards: [card({ id: "a", balanceCents: 2_808_00, promoEndMonth: "2027-06" })],
    });
    expect(requiredPaymentCents(p, "a")).toBe(234_00);
  });

  it("rounds up when the balance does not divide evenly", () => {
    const p = plan({
      cards: [card({ id: "a", balanceCents: 1_000_00, promoEndMonth: "2026-09" })],
    });
    // 100000 over 3 months → 33334, since 3 × 33333 falls short by 1
    expect(requiredPaymentCents(p, "a")).toBe(333_34);
  });

  it("accounts for freed cash arriving from other cards (waterfall-aware)", () => {
    const p = plan({
      cards: [
        card({ id: "helper", balanceCents: 200_00, plannedPaymentCents: 300_00 }),
        card({ id: "target", balanceCents: 1_200_00, promoEndMonth: "2026-12" }),
      ],
    });
    // helper clears in month 1; its 300/mo (plus the 100 remainder) covers target well before 2026-12
    expect(requiredPaymentCents(p, "target")).toBe(0);
  });

  it("requires the full balance when the promo ends in the start month", () => {
    const p = plan({
      cards: [card({ id: "a", balanceCents: 750_00, promoEndMonth: "2026-07" })],
    });
    expect(requiredPaymentCents(p, "a")).toBe(750_00);
  });

  it("measures against the promo end even when it lies beyond 120 months", () => {
    const p = plan({
      cards: [card({ id: "a", balanceCents: 150_00, promoEndMonth: "2039-06" })],
    });
    // 2026-07 … 2039-06 inclusive = 156 payment months; ceil(15000/156) = 97
    expect(requiredPaymentCents(p, "a")).toBe(97);
  });

  it("returns null for cards without a promo", () => {
    const p = plan({ cards: [card({ id: "a", balanceCents: 500_00 })] });
    expect(requiredPaymentCents(p, "a")).toBeNull();
  });

  it("returns null when the promo already expired", () => {
    const p = plan({
      cards: [card({ id: "a", balanceCents: 500_00, promoEndMonth: "2026-06" })],
    });
    expect(requiredPaymentCents(p, "a")).toBeNull();
  });

  it("throws for an unknown card id", () => {
    expect(() => requiredPaymentCents(plan({}), "nope")).toThrow();
  });
});
