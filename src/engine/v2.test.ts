import { describe, expect, it } from "vitest";
import type { CardInput, EventInput, PlanInput } from "./types";
import { loanPaymentCents, requiredPaymentCents, simulate } from "./simulate";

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

const summaryOf = (result: ReturnType<typeof simulate>, id: string) => {
  const summary = result.cards.find((c) => c.cardId === id);
  if (!summary) throw new Error(`no summary for ${id}`);
  return summary;
};

const monthCard = (result: ReturnType<typeof simulate>, monthIndex: number, id: string) => {
  const snapshot = result.months[monthIndex];
  if (!snapshot) throw new Error(`no month ${monthIndex}`);
  const state = snapshot.cards.find((c) => c.cardId === id);
  if (!state) throw new Error(`no card ${id} in ${snapshot.month}`);
  return state;
};

describe("lots: per-purchase promo windows", () => {
  it("fills lots by earliest promo deadline within a card", () => {
    const result = simulate(
      plan({
        cards: [
          card({
            id: "store",
            balanceCents: 1_000_00,
            plannedPaymentCents: 200_00,
            lots: [
              { id: "a", label: "Fridge", principalCents: 400_00, promoEndMonth: "2026-09" },
              { id: "b", label: "Deck", principalCents: 600_00, promoEndMonth: "2026-12" },
            ],
          }),
        ],
      }),
    );
    const lots = summaryOf(result, "store").lots;
    expect(lots).toBeDefined();
    const fridge = lots?.find((l) => l.lotId === "a");
    const deck = lots?.find((l) => l.lotId === "b");
    // 200/mo goes to the fridge first: clears in month 2, before its 2026-09 window
    expect(fridge?.payoffMonth).toBe("2026-08");
    expect(fridge?.paidBeforePromoEnd).toBe(true);
    // then the deck: 600 over months 3-5
    expect(deck?.payoffMonth).toBe("2026-11");
    expect(deck?.paidBeforePromoEnd).toBe(true);
    expect(summaryOf(result, "store").payoffMonth).toBe("2026-11");
    expect(result.alerts).toEqual([]);
  });

  it("reports a lot-level promo miss with residual and required payment", () => {
    const p = plan({
      cards: [
        card({
          id: "store",
          balanceCents: 600_00,
          plannedPaymentCents: 100_00,
          lots: [{ id: "a", label: "Sofa", principalCents: 600_00, promoEndMonth: "2026-08" }],
        }),
      ],
    });
    const result = simulate(p);
    const sofa = summaryOf(result, "store").lots?.find((l) => l.lotId === "a");
    expect(sofa?.paidBeforePromoEnd).toBe(false);
    expect(sofa?.residualAtPromoEndCents).toBe(400_00);
    expect(result.alerts).toEqual([
      {
        type: "promo-miss",
        cardId: "store",
        lotId: "a",
        lotLabel: "Sofa",
        residualCents: 400_00,
        requiredPaymentCents: 300_00,
      },
    ]);
    // required to clear the sofa within Jul+Aug = 600/2
    expect(requiredPaymentCents(p, "store", "a")).toBe(300_00);
  });

  it("treats balance above the lots as a remainder under the card promo", () => {
    const result = simulate(
      plan({
        cards: [
          card({
            id: "store",
            balanceCents: 1_000_00,
            plannedPaymentCents: 250_00,
            promoEndMonth: null,
            lots: [{ id: "a", label: "Tools", principalCents: 300_00, promoEndMonth: "2026-09" }],
          }),
        ],
      }),
    );
    // lot first: m1 250→50, m2 clears 50 and 200 flows into the remainder
    expect(monthCard(result, 0, "store").balanceCents).toBe(750_00);
    expect(monthCard(result, 1, "store").balanceCents).toBe(500_00);
    const tools = summaryOf(result, "store").lots?.find((l) => l.lotId === "a");
    expect(tools?.payoffMonth).toBe("2026-08");
  });

  it("uses the earliest lot deadline for cross-card allocation order", () => {
    const result = simulate(
      plan({
        cards: [
          card({ id: "z", balanceCents: 0, plannedPaymentCents: 100_00 }),
          card({
            id: "lotcard",
            balanceCents: 500_00,
            plannedPaymentCents: 50_00,
            lots: [{ id: "a", label: "A", principalCents: 500_00, promoEndMonth: "2026-10" }],
          }),
          card({ id: "plain", balanceCents: 500_00, plannedPaymentCents: 50_00, promoEndMonth: "2026-12" }),
        ],
      }),
    );
    // pool (z's 100) goes to the 2026-10 deadline, not the 2026-12 one
    expect(monthCard(result, 0, "lotcard").balanceCents).toBe(350_00);
    expect(monthCard(result, 0, "plain").balanceCents).toBe(450_00);
  });

  it("rechecks other deadlines when a freed payment clears one promo on a card", () => {
    const p = plan({
      cards: [
        card({ id: "paid", plannedPaymentCents: 200_00 }),
        card({
          id: "store",
          balanceCents: 550_00,
          lots: [
            { id: "lamp", label: "Lamp", principalCents: 50_00, promoEndMonth: "2026-07" },
            { id: "sofa", label: "Sofa", principalCents: 500_00, promoEndMonth: "2026-12" },
          ],
        }),
        card({ id: "other", balanceCents: 350_00, promoEndMonth: "2026-08" }),
      ],
    });
    const result = simulate(p);
    // July clears the lamp. The other card needs the rest of July and all of August.
    expect(monthCard(result, 0, "store").paymentCents).toBe(50_00);
    expect(monthCard(result, 0, "other").paymentCents).toBe(150_00);
    expect(summaryOf(result, "other").payoffMonth).toBe("2026-08");
    expect(requiredPaymentCents(p, "other")).toBe(0);
    expect(result.alerts).toEqual([]);

    const manual = simulate({ ...p, strategy: "manual", manualPriority: ["store"] });
    expect(monthCard(manual, 0, "store").paymentCents).toBe(200_00);
  });
});

describe("events: planned purchases, cards, loans, changes", () => {
  const event = <K extends EventInput["kind"]>(e: Extract<EventInput, { kind: K }>) => e;

  it("applies a purchase to the target card as a promo lot", () => {
    const result = simulate(
      plan({
        cards: [card({ id: "hd", balanceCents: 500_00, plannedPaymentCents: 100_00 })],
        events: [
          event({
            kind: "purchase",
            id: "ac",
            label: "AC unit",
            startMonth: "2026-09",
            amountCents: 300_00,
            targetCardId: "hd",
            promoMonths: 6,
          }),
        ],
      }),
    );
    // m1 400, m2 300, m3: +300 purchase then payment → 500
    expect(monthCard(result, 0, "hd").balanceCents).toBe(400_00);
    expect(monthCard(result, 2, "hd").balanceCents).toBe(500_00);
    const acLot = summaryOf(result, "hd").lots?.find((l) => l.lotId === "ac");
    expect(acLot).toBeDefined();
    // 6-month window starting 2026-09 ends 2027-02, inclusive
    expect(acLot?.paidBeforePromoEnd).toBe(true);
  });

  it("reopens a paid-off card and stops counting its payment as freed", () => {
    const result = simulate(
      plan({
        cards: [
          card({ id: "hd", balanceCents: 100_00, plannedPaymentCents: 100_00 }),
          card({ id: "other", balanceCents: 900_00, plannedPaymentCents: 50_00 }),
        ],
        events: [
          event({
            kind: "purchase",
            id: "reno",
            label: "Renovation",
            startMonth: "2026-09",
            amountCents: 300_00,
            targetCardId: "hd",
            promoMonths: null,
          }),
        ],
      }),
    );
    // hd clears in month 1; its 100 cascades to other in month 2
    expect(result.months[1]?.recurringFreedCents).toBe(100_00);
    // month 3: purchase reopens hd — no freed cash this month
    expect(result.months[2]?.recurringFreedCents).toBe(0);
    expect(monthCard(result, 2, "hd").balanceCents).toBe(200_00);
    // payoffMonth reflects the LAST time the balance reached zero
    expect(summaryOf(result, "hd").payoffMonth).toBe("2026-11");
  });

  it("adds a new card at its start month", () => {
    const result = simulate(
      plan({
        cards: [card({ id: "a", balanceCents: 300_00, plannedPaymentCents: 100_00 })],
        events: [
          event({
            kind: "new-card",
            id: "bf",
            label: "Store financing",
            startMonth: "2026-10",
            amountCents: 1_200_00,
            promoMonths: 12,
            plannedPaymentCents: 100_00,
          }),
        ],
      }),
    );
    expect(result.months[2]?.cards.find((c) => c.cardId === "bf")).toBeUndefined();
    // a cleared in month 3; in month 4 bf pays its 100 planned + a's 100 freed
    expect(monthCard(result, 3, "bf").balanceCents).toBe(1_000_00);
    expect(result.months[3]?.netCashFlowCents).toBe(
      (result.months[0]?.netCashFlowCents ?? 0) - 100_00,
    );
    expect(summaryOf(result, "bf").payoffMonth).not.toBeNull();
  });

  it("amortizes a new loan into the monthly expenses", () => {
    const result = simulate(
      plan({
        cards: [card({ id: "a", balanceCents: 900_00, plannedPaymentCents: 100_00 })],
        events: [
          event({
            kind: "new-loan",
            id: "roof",
            label: "Roof loan",
            startMonth: "2026-10",
            amountCents: 12_000_00,
            termMonths: 120,
            aprBps: 0,
          }),
        ],
      }),
    );
    // 0% APR: 12000/120 = 100/mo from 2026-10 on
    expect(result.months[0]?.expenseCents).toBe(5_000_00);
    expect(result.months[3]?.expenseCents).toBe(5_100_00);
    expect(result.months[3]?.netCashFlowCents).toBe(
      (result.months[0]?.netCashFlowCents ?? 0) - 100_00,
    );
  });

  it("computes the standard amortized payment", () => {
    expect(loanPaymentCents(12_000_00, 0, 120)).toBe(100_00);
    // 12% APR over 12 months on $12,000 → $1,066.19/mo (ceil to the cent)
    expect(loanPaymentCents(12_000_00, 1200, 12)).toBe(1_066_19);
  });

  it("adds a one-time lump payment to that month's pool", () => {
    const result = simulate(
      plan({
        cards: [card({ id: "a", balanceCents: 1_000_00, plannedPaymentCents: 100_00 })],
        events: [
          event({
            kind: "extra-payment",
            id: "bonus",
            label: "Bonus",
            startMonth: "2026-08",
            amountCents: 500_00,
          }),
        ],
      }),
    );
    expect(monthCard(result, 0, "a").balanceCents).toBe(900_00);
    expect(monthCard(result, 1, "a").balanceCents).toBe(300_00);
  });

  it("shifts income and expenses from the change month on", () => {
    const result = simulate(
      plan({
        cards: [card({ id: "a", balanceCents: 900_00, plannedPaymentCents: 100_00 })],
        events: [
          event({
            kind: "income-change",
            id: "raise",
            label: "Raise",
            startMonth: "2026-09",
            amountCents: 200_00,
          }),
          event({
            kind: "expense-change",
            id: "daycare",
            label: "Daycare ends",
            startMonth: "2026-09",
            amountCents: -150_00,
          }),
        ],
      }),
    );
    expect(result.months[0]?.incomeCents).toBe(10_000_00);
    expect(result.months[2]?.incomeCents).toBe(10_200_00);
    expect(result.months[2]?.expenseCents).toBe(4_850_00);
  });
});

describe("review fixes: reopen semantics", () => {
  it("updates payoffMonth when a reopening purchase clears within its arrival month", () => {
    const result = simulate(
      plan({
        cards: [card({ id: "z", balanceCents: 0, plannedPaymentCents: 400_00 })],
        events: [
          {
            kind: "purchase",
            id: "grill",
            label: "Grill",
            startMonth: "2026-09",
            amountCents: 300_00,
            targetCardId: "z",
            promoMonths: null,
          },
        ],
      }),
    );
    expect(summaryOf(result, "z").payoffMonth).toBe("2026-09");
    expect(result.debtFreeMonth).toBe("2026-09");
  });

  it("flags a reopened card that never re-clears as unpayable with no stale payoff", () => {
    const result = simulate(
      plan({
        cards: [card({ id: "a", balanceCents: 100_00, plannedPaymentCents: 100_00 })],
        events: [
          {
            kind: "purchase",
            id: "big",
            label: "Huge purchase",
            startMonth: "2027-01",
            amountCents: 50_000_00,
            targetCardId: "a",
            promoMonths: null,
          },
        ],
      }),
    );
    expect(summaryOf(result, "a").payoffMonth).toBeNull();
    expect(result.debtFreeMonth).toBeNull();
    expect(result.alerts.some((al) => al.type === "unpayable" && al.cardId === "a")).toBe(true);
  });

  it("keeps the card-level required payment scoped to the promo window despite later purchases", () => {
    const p = plan({
      cards: [
        card({ id: "a", balanceCents: 600_00, plannedPaymentCents: 100_00, promoEndMonth: "2026-09" }),
      ],
      events: [
        {
          kind: "purchase",
          id: "later",
          label: "Post-promo purchase",
          startMonth: "2027-01",
          amountCents: 5_000_00,
          targetCardId: "a",
          promoMonths: null,
        },
      ],
    });
    // 600 over Jul-Sep = 200/mo clears the promo balance; the 2027 purchase is irrelevant
    expect(requiredPaymentCents(p, "a")).toBe(200_00);
    const result = simulate(p);
    const miss = result.alerts.find((al) => al.type === "promo-miss" && al.cardId === "a");
    expect(miss?.type === "promo-miss" && miss.requiredPaymentCents).toBe(200_00);
  });
});

describe("review fixes: events and termination", () => {
  it("ignores a purchase whose target card no longer exists", () => {
    const result = simulate(
      plan({
        cards: [card({ id: "a", balanceCents: 300_00, plannedPaymentCents: 300_00 })],
        events: [
          {
            kind: "purchase",
            id: "stale",
            label: "Stale",
            startMonth: "2027-07",
            amountCents: 100_00,
            targetCardId: "deleted-card",
            promoMonths: null,
          },
        ],
      }),
    );
    expect(result.debtFreeMonth).toBe("2026-07");
    expect(result.months).toHaveLength(1);
  });

  it("lets a same-month purchase land on a card created by a new-card event", () => {
    const result = simulate(
      plan({
        cards: [],
        events: [
          {
            kind: "purchase",
            id: "tv",
            label: "TV",
            startMonth: "2026-09",
            amountCents: 500_00,
            targetCardId: "bb",
            promoMonths: 6,
          },
          {
            kind: "new-card",
            id: "bb",
            label: "Store card",
            startMonth: "2026-09",
            amountCents: 0,
            promoMonths: null,
            plannedPaymentCents: 250_00,
          },
        ],
      }),
    );
    expect(summaryOf(result, "bb").payoffMonth).toBe("2026-10");
    expect(result.debtFreeMonth).toBe("2026-10");
  });

  it("finds shortfalls from schedule events that start after the debt-free month", () => {
    const result = simulate(
      plan({
        incomeCents: 3_000_00,
        expenseCents: 2_500_00,
        cards: [card({ id: "a", balanceCents: 500_00, plannedPaymentCents: 500_00 })],
        events: [
          {
            kind: "new-loan",
            id: "l",
            label: "Loan",
            startMonth: "2026-09",
            amountCents: 60_000_00,
            termMonths: 60,
            aprBps: 0,
          },
        ],
      }),
    );
    // debt-free 2026-07; from 2026-09 the 1000/mo loan payment exceeds the 500 surplus
    expect(result.debtFreeMonth).toBe("2026-07");
    expect(result.alerts).toContainEqual({
      type: "negative-cash-flow",
      monthlyShortfallCents: 500_00,
      month: "2026-09",
    });
  });
});

describe("review fixes: lot arithmetic and card-level status", () => {
  it("treats the card balance as authoritative when stale lots exceed it", () => {
    const result = simulate(
      plan({
        cards: [
          card({
            id: "store",
            balanceCents: 0,
            plannedPaymentCents: 0,
            lots: [
              { id: "a", label: "Fridge", principalCents: 400_00, promoEndMonth: "2027-03" },
              { id: "b", label: "Deck", principalCents: 400_00, promoEndMonth: "2027-06" },
            ],
          }),
        ],
      }),
    );
    expect(result.months[0]?.totalBalanceCents).toBe(0);
    expect(result.debtFreeMonth).toBe("2026-07");
    expect(result.alerts).toEqual([]);
  });

  it("trims over-allocated lots in payment order (earliest deadline first)", () => {
    const result = simulate(
      plan({
        cards: [
          card({
            id: "store",
            balanceCents: 500_00,
            plannedPaymentCents: 500_00,
            lots: [
              { id: "a", label: "Fridge", principalCents: 400_00, promoEndMonth: "2027-03" },
              { id: "b", label: "Deck", principalCents: 400_00, promoEndMonth: "2027-06" },
            ],
          }),
        ],
      }),
    );
    // payments fill earliest deadlines first, so the 300 overage is what was
    // already paid off the fridge: it enters at 100, the deck at 400 — Σ = 500
    expect(result.months[0]?.totalBalanceCents).toBe(0);
    expect(result.debtFreeMonth).toBe("2026-07");
  });

  it("keeps the card on-track at its promo end when the residual belongs to later-window lots", () => {
    const p = plan({
      cards: [
        card({
          id: "store",
          balanceCents: 1_100_00,
          plannedPaymentCents: 150_00,
          promoEndMonth: "2026-09",
          lots: [{ id: "tv", label: "TV", principalCents: 500_00, promoEndMonth: "2027-06" }],
        }),
      ],
    });
    // remainder 600 under the card promo misses at 150/mo (450 paid by Sep);
    // the fix for it must be lot-scoped: 200/mo — not sized to clear the TV too
    const result = simulate(p);
    const miss = result.alerts.find((al) => al.type === "promo-miss" && al.cardId === "store");
    expect(miss?.type === "promo-miss" && miss.requiredPaymentCents).toBe(200_00);

    // and at 200/mo everything is on time: remainder by Sep, TV well inside 2027-06
    const fixed = simulate({
      ...p,
      cards: p.cards.map((c) => ({ ...c, plannedPaymentCents: 200_00 })),
    });
    expect(fixed.alerts).toEqual([]);
    expect(summaryOf(fixed, "store").paidBeforePromoEnd).toBe(true);
  });
});

describe("per-card start months and monthly budgets", () => {
  it("does not warn about an unused part of the final payment budget", () => {
    const result = simulate(
      plan({
        incomeCents: 5_100_00,
        cards: [card({ id: "a", balanceCents: 50_00, plannedPaymentCents: 300_00 })],
      }),
    );
    expect(result.months[0]?.netCashFlowCents).toBe(50_00);
    expect(result.alerts).toEqual([]);
  });

  it("includes a one-time payment in the month it causes a shortfall", () => {
    const result = simulate(
      plan({
        incomeCents: 5_200_00,
        cards: [card({ id: "a", balanceCents: 500_00, plannedPaymentCents: 100_00 })],
        events: [
          {
            kind: "extra-payment",
            id: "extra",
            label: "Extra payment",
            startMonth: "2026-08",
            amountCents: 300_00,
          },
        ],
      }),
    );
    expect(result.months[1]?.netCashFlowCents).toBe(-200_00);
    expect(result.alerts).toEqual([
      { type: "negative-cash-flow", monthlyShortfallCents: 200_00, month: "2026-08" },
    ]);
  });

  it("keeps a future-start card idle until its month", () => {
    const result = simulate(
      plan({
        cards: [
          card({ id: "later", balanceCents: 600_00, plannedPaymentCents: 300_00, startMonth: "2026-09" }),
          card({ id: "now", balanceCents: 400_00, plannedPaymentCents: 100_00 }),
        ],
      }),
    );
    expect(monthCard(result, 0, "later").balanceCents).toBe(600_00);
    expect(monthCard(result, 0, "later").paymentCents).toBe(0);
    expect(monthCard(result, 2, "later").balanceCents).toBe(300_00);
    expect(summaryOf(result, "later").payoffMonth).toBe("2026-10");
  });

  it("flags the worst negative month with its month", () => {
    const result = simulate(
      plan({
        incomeCents: 3_000_00,
        expenseCents: 2_500_00,
        cards: [card({ id: "a", balanceCents: 6_000_00, plannedPaymentCents: 400_00 })],
        events: [
          {
            kind: "new-loan",
            id: "l",
            label: "Loan",
            startMonth: "2026-10",
            amountCents: 24_000_00,
            termMonths: 120,
            aprBps: 0,
          },
        ],
      }),
    );
    // base: 3000−2500−400 = +100; loan adds 200/mo from Oct → worst −100 at 2026-10
    expect(result.alerts).toContainEqual({
      type: "negative-cash-flow",
      monthlyShortfallCents: 100_00,
      month: "2026-10",
    });
  });
});
