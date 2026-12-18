import { describe, expect, it } from "vitest";
import type {
  Alert,
  CardInput,
  CardSummary,
  ForecastResult,
  LotSummary,
  PlanInput,
  ScheduleAccount,
  ScheduleEvent,
  ScheduleInput,
  ScheduleResult,
  TransferAdvice,
} from "@/engine";
import { buildNextMoves } from "@/lib/next-moves";

const TODAY = "2026-03-10";

const account = (id: string, name: string, asOf = TODAY): ScheduleAccount => ({
  id,
  name,
  balanceCents: 1_000_00,
  asOf,
});

const accounts = [account("main", "Bank Checking 1111"), account("bills", "Bank Bills 2222")];

const makeInput = (over: Partial<ScheduleInput> = {}): ScheduleInput => ({
  today: TODAY,
  horizonDays: 30,
  accounts,
  items: [],
  fundingAccountId: "main",
  ...over,
});

const makeResult = (over: Partial<ScheduleResult> = {}): ScheduleResult => ({
  events: [],
  days: [],
  todayBalanceCents: 1_000_00,
  accountsToday: [],
  lowPoint: { date: TODAY, balanceCents: 1_000_00 },
  firstNegativeDate: null,
  transfers: [],
  unscheduled: [],
  ...over,
});

const makeForecast = (alerts: Alert[] = [], cards: CardSummary[] = []): ForecastResult => ({
  debtFreeMonth: null,
  months: [],
  cards,
  alerts,
});

const card = (id: string, over: Partial<CardInput> = {}): CardInput => ({
  id,
  name: id,
  owner: "A",
  limitCents: 5_000_00,
  balanceCents: 1_000_00,
  promoEndMonth: null,
  plannedPaymentCents: 100_00,
  ...over,
});

const makePlan = (cards: CardInput[] = []): PlanInput => ({
  startMonth: "2026-03",
  incomeCents: 0,
  expenseCents: 0,
  cards,
  strategy: "deadline-first",
});

const missed = (cardId: string, over: Partial<CardSummary> = {}): CardSummary => ({
  cardId,
  payoffMonth: null,
  paidBeforePromoEnd: false,
  residualAtPromoEndCents: 100_00,
  ...over,
});

const transfer = (over: Partial<TransferAdvice> = {}): TransferAdvice => ({
  date: TODAY,
  fromAccountId: "main",
  toAccountId: "bills",
  cents: 500_00,
  shortCents: 0,
  firstShortDate: "2026-03-12",
  firstShortLabel: "Rent",
  coversThrough: "2026-03-24",
  overdrawn: false,
  tight: false,
  ...over,
});

const build = (
  over: {
    input?: Partial<ScheduleInput>;
    result?: Partial<ScheduleResult>;
    alerts?: Alert[];
    cards?: CardSummary[];
    planCards?: CardInput[];
    cardNames?: Map<string, string>;
  } = {},
) =>
  buildNextMoves({
    today: TODAY,
    input: makeInput(over.input),
    result: makeResult(over.result),
    forecast: makeForecast(over.alerts, over.cards),
    plan: makePlan(over.planCards),
    cardNames: over.cardNames ?? new Map(),
  });

describe("buildNextMoves", () => {
  it("returns nothing when nothing needs attention", () => {
    expect(build()).toEqual([]);
  });

  it("turns a funded transfer into an action", () => {
    const [move] = build({ result: { transfers: [transfer()] } });
    expect(move).toMatchObject({
      tone: "action",
      date: TODAY,
      title: "Move $500.00 from ••1111 to ••2222",
      detail: "Covers bills through Mar 24.",
    });
  });

  it("warns when a bill drafts the same day as a tight transfer", () => {
    const [move] = build({
      result: {
        transfers: [transfer({ date: "2026-03-12", tight: true, firstShortDate: "2026-03-12", firstShortLabel: "Rent" })],
      },
    });
    expect(move).toMatchObject({
      tone: "warn",
      title: "Move $500.00 from ••1111 to ••2222",
      detail: "Rent drafts that same day. Move it the moment the paycheck shows.",
    });
  });

  it("merges a short transfer with the next payday transfer on the draft day", () => {
    const moves = build({
      result: {
        transfers: [
          transfer({ cents: 200_00, shortCents: 300_00, firstShortDate: "2026-03-13" }),
          transfer({ date: "2026-03-13", cents: 400_00, shortCents: 0 }),
        ],
      },
    });
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({
      tone: "warn",
      date: "2026-03-13",
      title: "Move $600.00 from ••1111 to ••2222",
      detail: "Rent drafts that same day. Move it the moment the paycheck shows.",
    });
  });

  it("says today when a tight transfer's bill drafts today", () => {
    const [move] = build({
      result: { transfers: [transfer({ tight: true, firstShortDate: TODAY, firstShortLabel: "Rent" })] },
    });
    expect(move?.detail).toBe("Rent drafts today. Move it now.");
  });

  it("warns that an overdrawn account needs the money", () => {
    const [today, later] = build({
      result: {
        transfers: [
          transfer({ overdrawn: true, tight: true, firstShortDate: TODAY, firstShortLabel: "Bank Bills 2222" }),
          transfer({
            date: "2026-03-12",
            overdrawn: true,
            tight: true,
            firstShortDate: "2026-03-12",
            firstShortLabel: "Bank Bills 2222",
          }),
        ],
      },
    });
    expect(today).toMatchObject({
      tone: "warn",
      title: "Move $500.00 from ••1111 to ••2222",
      detail: "••2222 is already below zero. Move it today.",
    });
    expect(later?.detail).toBe("••2222 is already below zero. Move it the moment the paycheck shows.");
  });

  it("keeps a transfer that is still short as a critical move", () => {
    const [move] = build({ result: { transfers: [transfer({ cents: 100_00, shortCents: 400_00 })] } });
    expect(move).toMatchObject({
      tone: "crit",
      title: "Move $100.00 from ••1111 to ••2222",
      detail: "Still $400.00 short for bills through Mar 24.",
    });
  });

  it("names the short account when nothing can move", () => {
    const [move] = build({
      result: { transfers: [transfer({ cents: 0, shortCents: 400_00, firstShortDate: "2026-03-12" })] },
    });
    expect(move).toMatchObject({
      tone: "crit",
      title: "••2222 runs short on Mar 12",
      detail: "Still $400.00 short for bills through Mar 24.",
    });
  });

  it("ignores transfers more than 14 days out", () => {
    expect(build({ result: { transfers: [transfer({ date: "2026-03-25" })] } })).toEqual([]);
    expect(build({ result: { transfers: [transfer({ date: "2026-03-24" })] } })).toHaveLength(1);
  });

  it("caps transfer moves at two", () => {
    const transfers = [transfer(), transfer({ date: "2026-03-12" }), transfer({ date: "2026-03-14" })];
    expect(build({ result: { transfers } })).toHaveLength(2);
  });

  it("flags the first negative day with the low point and next paycheck", () => {
    const paycheck: ScheduleEvent = {
      key: "pay:2026-03-20",
      date: "2026-03-20",
      itemId: "pay",
      label: "Paycheck",
      kind: "income",
      accountId: "main",
      cents: 2_000_00,
      past: false,
      estimated: false,
      balanceAfterCents: 0,
    };
    const [move] = build({
      result: {
        firstNegativeDate: "2026-03-15",
        lowPoint: { date: "2026-03-18", balanceCents: -250_00 },
        events: [paycheck],
      },
    });
    expect(move).toMatchObject({
      tone: "crit",
      date: "2026-03-15",
      title: "Cash drops below zero on Sun, Mar 15",
      detail: "Lowest point -$250.00 on Mar 18. Next paycheck: Mar 20.",
    });
  });

  it("flags monthly overspend", () => {
    const [move] = build({
      alerts: [{ type: "negative-cash-flow", monthlyShortfallCents: 120_00, month: "2026-04" }],
    });
    expect(move).toMatchObject({
      tone: "warn",
      date: null,
      title: "The monthly plan overspends by $120.00",
      href: "/forecast",
      hrefLabel: "Open Forecast",
    });
  });

  it("counts cards that miss a card-level deadline still ahead", () => {
    const [move] = build({
      planCards: [card("c1", { promoEndMonth: "2026-06" }), card("c2", { promoEndMonth: "2026-03" })],
      cards: [missed("c1"), missed("c2")],
      cardNames: new Map([
        ["c1", "Card One"],
        ["c2", "Card Two"],
      ]),
    });
    expect(move).toMatchObject({
      tone: "warn",
      title: "2 cards will miss a 0% deadline at current payments",
      detail: "Card One, Card Two",
      href: "/forecast",
      hrefLabel: "Fix in Forecast",
    });
  });

  it("ignores an unpayable card without a promo", () => {
    expect(
      build({
        alerts: [{ type: "unpayable", cardId: "c1", requiredPaymentCents: null }],
        planCards: [card("c1")],
        cards: [missed("c1", { paidBeforePromoEnd: null, residualAtPromoEndCents: null })],
      }),
    ).toEqual([]);
  });

  it("ignores a promo that ended before the plan start", () => {
    expect(
      build({
        planCards: [card("c1", { promoEndMonth: "2026-02" })],
        cards: [missed("c1")],
      }),
    ).toEqual([]);
  });

  it("counts a missed lot deadline that is still ahead, not one that has passed", () => {
    const lots = (endA: string, endB: string): CardInput["lots"] => [
      { id: "l1", label: "TV", principalCents: 500_00, promoEndMonth: endA },
      { id: "l2", label: "Sofa", principalCents: 500_00, promoEndMonth: endB },
    ];
    const lotSummary = (lotId: string): LotSummary[] => [
      { lotId, label: lotId, payoffMonth: null, paidBeforePromoEnd: false, residualAtPromoEndCents: 100_00 },
    ];
    const ahead = build({
      planCards: [card("c1", { lots: lots("2026-02", "2026-08") })],
      cards: [missed("c1", { paidBeforePromoEnd: null, residualAtPromoEndCents: null, lots: lotSummary("l2") })],
    });
    expect(ahead[0]?.title).toBe("1 card will miss a 0% deadline at current payments");
    const passed = build({
      planCards: [card("c1", { lots: lots("2026-02", "2026-08") })],
      cards: [missed("c1", { paidBeforePromoEnd: null, residualAtPromoEndCents: null, lots: lotSummary("l1") })],
    });
    expect(passed).toEqual([]);
  });

  it("counts a missed deadline on a card or lot that an event creates", () => {
    const eventLot: LotSummary[] = [
      { lotId: "buy", label: "Couch", payoffMonth: null, paidBeforePromoEnd: false, residualAtPromoEndCents: 100_00 },
    ];
    const moves = build({
      planCards: [card("c1")],
      cards: [
        missed("c1", { paidBeforePromoEnd: null, residualAtPromoEndCents: null, lots: eventLot }),
        missed("new-card"),
      ],
    });
    expect(moves[0]?.title).toBe("2 cards will miss a 0% deadline at current payments");
  });

  it("names three cards and counts the rest", () => {
    const ids = ["c1", "c2", "c3", "c4", "c5"];
    const [move] = build({
      planCards: ids.map((id) => card(id, { promoEndMonth: "2026-09" })),
      cards: ids.map((id) => missed(id)),
      cardNames: new Map(ids.map((id) => [id, id.toUpperCase()])),
    });
    expect(move?.detail).toBe("C1, C2, C3 and 2 more");
  });

  it("uses the singular for one card", () => {
    const [move] = build({
      planCards: [card("c1", { promoEndMonth: "2026-09" })],
      cards: [missed("c1")],
      cardNames: new Map([["c1", "Card One"]]),
    });
    expect(move?.title).toBe("1 card will miss a 0% deadline at current payments");
  });

  it("warns when balances are more than a week old", () => {
    const stale = [account("main", "Bank Checking 1111", "2026-03-01"), account("bills", "Bank Bills 2222")];
    const [move] = build({ input: { accounts: stale } });
    expect(move).toMatchObject({
      tone: "info",
      title: "Balances are 9 days old",
      href: "/networth",
      hrefLabel: "Update balances",
    });
  });

  it("stays quiet at exactly seven days", () => {
    const week = [account("main", "Bank Checking 1111", "2026-03-03")];
    expect(build({ input: { accounts: week } })).toEqual([]);
  });

  it("returns at most five moves, in rule order", () => {
    const moves = build({
      input: { accounts: [account("main", "Bank Checking 1111", "2026-02-01"), account("bills", "Bank Bills 2222")] },
      result: {
        transfers: [transfer(), transfer({ date: "2026-03-12" }), transfer({ date: "2026-03-14" })],
        firstNegativeDate: "2026-03-15",
      },
      alerts: [
        { type: "negative-cash-flow", monthlyShortfallCents: 10_00, month: "2026-04" },
      ],
      planCards: [card("c1", { promoEndMonth: "2026-09" })],
      cards: [missed("c1")],
    });
    expect(moves).toHaveLength(5);
    expect(moves.map((m) => m.tone)).toEqual(["action", "action", "crit", "warn", "warn"]);
  });
});
