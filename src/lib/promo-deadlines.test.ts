import { describe, expect, it } from "vitest";
import type { CardInput, ForecastResult, PlanInput } from "@/engine";
import { simulate } from "@/engine";
import { buildPromoDeadlines } from "@/lib/promo-deadlines";

const card = (over: Partial<CardInput> & { id: string }): CardInput => ({
  name: over.id,
  owner: "Owner",
  limitCents: 5_000_00,
  balanceCents: 1_000_00,
  promoEndMonth: null,
  plannedPaymentCents: 100_00,
  ...over,
});

const plan = (cards: CardInput[]): PlanInput => ({
  startMonth: "2026-12",
  incomeCents: 0,
  expenseCents: 0,
  cards,
  strategy: "deadline-first",
});

const forecast = (cards: ForecastResult["cards"]): ForecastResult => ({
  debtFreeMonth: null,
  months: [],
  cards,
  alerts: [],
});

describe("buildPromoDeadlines", () => {
  it("emits a card-level deadline from the card summary", () => {
    const out = buildPromoDeadlines(
      plan([card({ id: "c1", name: "Alpha", promoEndMonth: "2027-03", balanceCents: 900_00 })]),
      forecast([
        { cardId: "c1", payoffMonth: null, paidBeforePromoEnd: false, residualAtPromoEndCents: 250_00 },
      ]),
    );
    expect(out).toEqual([
      {
        key: "c1",
        cardId: "c1",
        cardName: "Alpha",
        owner: "Owner",
        label: null,
        promoEndMonth: "2027-03",
        monthsLeft: 3,
        balanceCents: 900_00,
        status: "short",
        residualCents: 250_00,
      },
    ]);
  });

  it("marks on-track cards with zero residual", () => {
    const [d] = buildPromoDeadlines(
      plan([card({ id: "c1", promoEndMonth: "2026-12" })]),
      forecast([
        { cardId: "c1", payoffMonth: "2026-12", paidBeforePromoEnd: true, residualAtPromoEndCents: 0 },
      ]),
    );
    expect(d).toMatchObject({ status: "on-track", monthsLeft: 0, residualCents: 0 });
  });

  it("marks windows before the plan start as ended", () => {
    const [d] = buildPromoDeadlines(
      plan([card({ id: "c1", promoEndMonth: "2026-10" })]),
      forecast([
        { cardId: "c1", payoffMonth: null, paidBeforePromoEnd: false, residualAtPromoEndCents: 1_000_00 },
      ]),
    );
    expect(d).toMatchObject({ status: "ended", monthsLeft: -2, residualCents: 1_000_00 });
  });

  it("skips cards without a promo or without a balance", () => {
    const out = buildPromoDeadlines(
      plan([
        card({ id: "none" }),
        card({ id: "paid", promoEndMonth: "2027-01", balanceCents: 0 }),
      ]),
      forecast([]),
    );
    expect(out).toEqual([]);
  });

  it("emits one deadline per lot, joined by lotId, skipping empty or promo-less lots", () => {
    const out = buildPromoDeadlines(
      plan([
        card({
          id: "c1",
          name: "Beta",
          promoEndMonth: "2028-01",
          balanceCents: 850_00,
          lots: [
            { id: "l1", label: "Sofa", principalCents: 600_00, promoEndMonth: "2027-06" },
            { id: "l2", label: "Rug", principalCents: 200_00, promoEndMonth: "2027-02" },
            { id: "l3", label: "Gone", principalCents: 0, promoEndMonth: "2027-04" },
            { id: "l4", label: "No promo", principalCents: 50_00, promoEndMonth: null },
          ],
        }),
      ]),
      forecast([
        {
          cardId: "c1",
          payoffMonth: null,
          paidBeforePromoEnd: null,
          residualAtPromoEndCents: null,
          lots: [
            { lotId: "l1", label: "Sofa", payoffMonth: null, paidBeforePromoEnd: false, residualAtPromoEndCents: 120_00 },
            { lotId: "l2", label: "Rug", payoffMonth: "2027-01", paidBeforePromoEnd: true, residualAtPromoEndCents: 0 },
          ],
        },
      ]),
    );
    expect(out.map((d) => [d.key, d.label, d.status, d.residualCents, d.balanceCents])).toEqual([
      ["c1:l2", "Rug", "on-track", 0, 200_00],
      ["c1:l1", "Sofa", "short", 120_00, 600_00],
    ]);
  });

  it("emits a card-level row for balance beyond the lots, with the card summary status", () => {
    const out = buildPromoDeadlines(
      plan([
        card({
          id: "c1",
          promoEndMonth: "2027-09",
          balanceCents: 1_000_00,
          lots: [{ id: "l1", label: "Sofa", principalCents: 600_00, promoEndMonth: "2027-06" }],
        }),
      ]),
      forecast([
        {
          cardId: "c1",
          payoffMonth: null,
          paidBeforePromoEnd: false,
          residualAtPromoEndCents: 90_00,
          lots: [
            { lotId: "l1", label: "Sofa", payoffMonth: "2027-05", paidBeforePromoEnd: true, residualAtPromoEndCents: 0 },
          ],
        },
      ]),
    );
    expect(out.map((d) => [d.key, d.label, d.status, d.residualCents, d.balanceCents])).toEqual([
      ["c1:l1", "Sofa", "on-track", 0, 600_00],
      ["c1:__rest", null, "short", 90_00, 400_00],
    ]);
  });

  it("emits no remainder row when the lots cover the balance or the card has no promo", () => {
    const lots = [{ id: "l1", label: "Sofa", principalCents: 600_00, promoEndMonth: "2027-06" }];
    const out = buildPromoDeadlines(
      plan([
        card({ id: "full", promoEndMonth: "2027-09", balanceCents: 600_00, lots }),
        card({ id: "nopromo", promoEndMonth: null, balanceCents: 900_00, lots }),
      ]),
      forecast([]),
    );
    expect(out.map((d) => d.key)).toEqual(["full:l1", "nopromo:l1"]);
  });

  it("trims lots that exceed the card balance earliest deadline first, like the engine", () => {
    // Promo windows are over (before startMonth), so each lot's residual is its starting balance.
    const lots = [
      { id: "late", label: "Late", principalCents: 500_00, promoEndMonth: "2026-11" },
      { id: "early", label: "Early", principalCents: 300_00, promoEndMonth: "2026-09" },
      { id: "none", label: "None", principalCents: 100_00, promoEndMonth: null },
      { id: "mid", label: "Mid", principalCents: 200_00, promoEndMonth: "2026-10" },
    ];
    const p = plan([card({ id: "c1", balanceCents: 700_00, promoEndMonth: null, lots })]);
    const out = buildPromoDeadlines(p, simulate(p));
    const engine = new Map(
      (simulate(p).cards[0]?.lots ?? []).map((l) => [l.lotId, l.residualAtPromoEndCents]),
    );
    // 1,100 of lots vs a 700 balance: the 400 overage clears "early" and takes 100 off "mid".
    expect(out.map((d) => [d.key, d.balanceCents])).toEqual([
      ["c1:mid", engine.get("mid")],
      ["c1:late", engine.get("late")],
    ]);
    expect(engine.get("early")).toBe(0);
    expect(engine.get("mid")).toBe(100_00);
    expect(engine.get("late")).toBe(500_00);
  });

  it("sorts by promo end month, then card name", () => {
    const out = buildPromoDeadlines(
      plan([
        card({ id: "z", name: "Zed", promoEndMonth: "2027-02" }),
        card({ id: "b", name: "Bee", promoEndMonth: "2027-02" }),
        card({ id: "a", name: "Ace", promoEndMonth: "2027-05" }),
        card({ id: "e", name: "Early", promoEndMonth: "2026-12" }),
      ]),
      forecast([]),
    );
    expect(out.map((d) => d.cardName)).toEqual(["Early", "Bee", "Zed", "Ace"]);
  });
});
